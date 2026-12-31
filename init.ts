import plugin from "@opencode/plugin"
import ui from "@opencode/ui"

// ── Simple Archive ──────────────────────────────────────────────────────────

type HideMode = "timed" | "reply" | "forever"

type HiddenRecord = {
  id: string
  server: string
  title: string
  directory: string
  mode: HideMode
  hiddenAt: number
  until?: number
  messagesVersion?: number
  sawBusy?: boolean
}

type ArchivedSession = {
  id: string
  title?: string
  parentID?: string
  location?: { directory?: string }
  time?: { archived?: number | string; updated?: number | string }
}

type RowItem = {
  key: string
  kind: "hidden" | "archived"
  id: string
  server: string
  title: string
  directory: string
  mode?: HideMode
  until?: number
  closedAt: number
}

const ARCHIVE_PATH = "/api/session?parentID=null&archived=true&order=desc&limit=200"
const HIDDEN_ANCHOR_KEY = "opencode-bevry-plugin-hidden-anchor"
const DAY = 24 * 60 * 60 * 1000
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const LEGACY_HIDDEN = [
  "ses_d6245c5b2ffe14LeMYLDPovkYi",
  "ses_d538494ceffez7AcWd86gYSRpN",
  "ses_d56461e1affd6RcunsIizUhfv7",
  "ses_d628af914ffeFtJr0XbUyG6Uqx",
  "ses_d60baffc2ffdtdDzIRI6elsYqG",
  "ses_d5ded6d9effd07fnS5BVKe8Fe1",
  "ses_d5de0b163ffdsGEVSUkdbpnVGE",
  "ses_d934b47c9ffeKQUiZz1msOFNRv",
  "ses_d5a0b3009ffe5zpSGWvLx3yM8q",
  "ses_d9d0c943cffd4mPWKMhqYPcpk6",
  "ses_d76dd651fffe4pwOn0e4EB0zjG",
]
const GROUP_PROPS = Object.freeze({ w: "full" as const, px: 8, py: 4, gap: 2 })
const ROW_PROPS = Object.freeze({
  w: "full" as const,
  gap: 6,
  px: 0,
  py: 3,
  align: "center" as const,
  justify: "between" as const,
  hover: "surface-hover" as const,
  radius: 6,
})
const LEFT_PROPS = Object.freeze({ gap: 0, grow: 1, minW: 0, shrink: true })
const RIGHT_PROPS = Object.freeze({ gap: 2, align: "center" as const, shrink: true })
const TITLE_LABEL = Object.freeze({ size: 12, truncate: true, noWrap: true })
const DIRECTORY_LABEL = Object.freeze({ size: 10, color: "text-weak" as const, truncate: true, noWrap: true })
const UNTIL_LABEL = Object.freeze({
  size: 10,
  color: "text-weak" as const,
  noWrap: true,
  tabular: true,
  textAlign: "end" as const,
  w: 72,
})

function normalizeServer(server?: string): string {
  if (!server || server === "sidecar") return "local"
  return server
}

function projectName(directory?: string): string {
  if (!directory) return ""
  const parts = directory.replace(/\/+$/, "").split("/")
  return parts[parts.length - 1] || ""
}

function toMs(value?: number | string): number {
  if (typeof value === "number") return value
  if (typeof value === "string") {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? 0 : parsed
  }
  return 0
}

function eventSessionId(event: { data?: any } | undefined): string {
  const data = event?.data
  if (!data) return ""
  return (
    data.sessionID ||
    data.id ||
    data.info?.id ||
    data.properties?.sessionID ||
    data.properties?.info?.id ||
    ""
  )
}

function pad2(value: number): string {
  return value < 10 ? "0" + value : String(value)
}

// ── Session Project ─────────────────────────────────────────────────────────

type ProjectInfo = {
  id: string
  canonical: string
  name?: string
  time?: { active?: number; updated?: number; archived?: number }
  sandboxes?: string[]
}

type PickDirectoryOptionsWithStart = PickDirectoryOptions & {
  directory?: string
}

const ADD_PROJECT_VALUE = "__add_project__"

function sessionBasename(path: string): string {
  const parts = normalizeSessionPath(path).split("/")
  return parts[parts.length - 1] || path
}

function normalizeSessionPath(path: string | undefined): string {
  if (!path) return ""
  return path.replace(/\\/g, "/").replace(/\/+$/, "")
}

function projectLabel(project: ProjectInfo): string {
  const name = (project.name || "").trim()
  return name || sessionBasename(project.canonical) || project.id
}

// ── Default App Open ────────────────────────────────────────────────────────

type FileEntry = {
  key: string
  path: string
  name: string
  absolute: boolean
}

const BUTTON_KEY = "default-open-button"
const MENU_KEY = "default-open-menu"

function fileBasename(path: string): string {
  const parts = path.replace(/\/+$/, "").split("/")
  return parts[parts.length - 1] || path
}

function readOpenFiles(Layout: any, sessionId?: string): FileEntry[] {
  const keys = Layout.StoredPanels(sessionId) || []
  const files: FileEntry[] = []
  const seen = new Set<string>()
  for (const key of keys) {
    if (typeof key !== "string" || !key.startsWith("file://")) continue
    const path = key.slice("file://".length)
    if (!path || seen.has(path)) continue
    seen.add(path)
    files.push({ key, path, name: fileBasename(path), absolute: path.startsWith("/") })
  }
  return files
}

export default plugin.defineWindow((ctx) => {
  // Simple Archive: archive/restore commands, hidden-store ownership, and the
  // collapsible Hidden group in the sidebar footer.
  {
    const Server = ctx.GetService("Server")
    const Sessions = ctx.GetService("Sessions")
    const Servers = ctx.GetService("Servers")
    const Store = ctx.GetService("Store")
    const System = ctx.GetService("System")
    const Toast = ctx.GetService("Toast")
    const changed = ctx.CreateSignal()
    const hidden = Store.Value<Record<string, HiddenRecord>>("hidden", {})
    const expanded = Store.Value<boolean>("hidden-expanded", false)
    const migrated = Store.Value<boolean>("hidden-migration", false)
    const owned = new Set<string>()
    const archivedOwned = new Set<string>()
    const archivedByServer = new Map<string, Set<string>>()

    const currentServer = (): string => normalizeServer(Servers.Current() || "local")

    const resolveSession = (sessionId: string): ReturnType<typeof Sessions.Get> => {
      const own = Sessions.Get(sessionId)
      if (own) return own
      for (const session of Sessions.List({ server: "*" })) {
        if (session && session.id === sessionId) return session
      }
      for (const session of Sessions.Open()) {
        if (session && session.id === sessionId) return session
      }
      return null
    }

    const readyServers = (): string[] => {
      const keys: string[] = []
      const seen = new Set<string>()
      const add = (raw?: string) => {
        const key = normalizeServer(raw)
        if (!key || seen.has(key)) return
        seen.add(key)
        keys.push(key)
      }
      for (const server of Servers.List() || []) {
        if (server && (server.state === "ready" || server.current)) add(server.key)
      }
      add(Servers.Current() || undefined)
      return keys
    }

    const recomputeArchivedOwned = () => {
      archivedOwned.clear()
      for (const ids of archivedByServer.values()) {
        for (const id of ids) archivedOwned.add(id)
      }
    }

    const setArchivedInBucket = (server: string, id: string, archived: boolean) => {
      const key = normalizeServer(server)
      const bucket = archivedByServer.get(key) || new Set<string>()
      if (archived) bucket.add(id)
      else bucket.delete(id)
      archivedByServer.set(key, bucket)
      recomputeArchivedOwned()
    }

    const localParts = (ms: number) => {
      const date = new Date(ms + System.UtcOffset(ms) * 1000)
      return {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth(),
        day: date.getUTCDate(),
        weekday: date.getUTCDay(),
        hours: date.getUTCHours(),
        minutes: date.getUTCMinutes(),
      }
    }

    const formatClock = (hours: number, minutes: number): string => {
      const suffix = hours >= 12 ? "pm" : "am"
      const hour = hours % 12 === 0 ? 12 : hours % 12
      return minutes === 0 ? hour + suffix : hour + ":" + pad2(minutes) + suffix
    }

    const formatUntil = (until: number, now: number): string => {
      const target = localParts(until)
      const current = localParts(now)
      const dayDiff = Math.round(
        (Date.UTC(target.year, target.month, target.day) - Date.UTC(current.year, current.month, current.day)) / DAY,
      )
      if (dayDiff === 0) return "until " + formatClock(target.hours, target.minutes)
      if (dayDiff > 0 && dayDiff < 7) return "until " + WEEKDAYS[target.weekday]
      return "until " + target.day + " " + MONTHS[target.month]
    }

    const readRecords = (): Record<string, HiddenRecord> => hidden.Get() || {}

    const updateRecords = (mutate: (next: Record<string, HiddenRecord>) => void) => {
      const next: Record<string, HiddenRecord> = { ...readRecords() }
      mutate(next)
      hidden.Set(next)
    }

    const syncOwners = () => {
      const shouldOwn = new Set<string>(Object.keys(readRecords()))
      for (const id of archivedOwned) shouldOwn.add(id)
      for (const id of shouldOwn) {
        if (!owned.has(id)) {
          Sessions.SetOwner(id, { hideFromList: true })
          owned.add(id)
        }
      }
      for (const id of Array.from(owned)) {
        if (!shouldOwn.has(id)) {
          Sessions.SetOwner(id)
          owned.delete(id)
        }
      }
    }

    const loadArchivedOwners = async () => {
      const keys = readyServers()
      if (keys.length === 0) return
      const results = await Promise.all(
        keys.map(async (server) => {
          try {
            const res = await Server.RequestAsync<{ data?: ArchivedSession[] }>(
              "GET",
              ARCHIVE_PATH,
              undefined,
              { server },
            )
            if (!res.ok) return null
            const ids = (res.json?.data || [])
              .filter((session) => session && session.parentID == null && session.id)
              .map((session) => session.id)
            return { server, ids }
          } catch {
            return null
          }
        }),
      )
      let any = false
      for (const result of results) {
        if (!result) continue
        any = true
        archivedByServer.set(result.server, new Set(result.ids))
      }
      if (!any && archivedByServer.size === 0) return
      for (const key of Array.from(archivedByServer.keys())) {
        if (!keys.includes(key)) archivedByServer.delete(key)
      }
      recomputeArchivedOwned()
      syncOwners()
      changed.Fire()
    }

    const pruneExpired = (now: number) => {
      const records = readRecords()
      const expired = Object.keys(records).filter((id) => {
        const record = records[id]
        return record.mode === "timed" && typeof record.until === "number" && record.until <= now
      })
      if (expired.length === 0) return false
      updateRecords((next) => {
        for (const id of expired) delete next[id]
      })
      return true
    }

    const unhide = (id: string) => {
      if (!(id in readRecords())) return
      updateRecords((next) => {
        delete next[id]
      })
    }

    const refresh = () => {
      Server.Invalidate("/api/session")
      changed.Fire()
    }

    const setArchived = async (sessionId: string, archived: boolean, server?: string) => {
      const targetServer = normalizeServer(server || currentServer())
      const res = await Server.RequestAsync(
        "PATCH",
        "/api/session/" + Server.EncodeUri(sessionId),
        { archived },
        { server: targetServer },
      )
      if (res.ok || res.status === 204) {
        setArchivedInBucket(targetServer, sessionId, archived)
        if (archived) unhide(sessionId)
        syncOwners()
        refresh()
      } else {
        Toast.Error(archived ? "Could not archive the session" : "Could not restore the session", res.error || res.text)
      }
    }

    const restoreItem = async (item: RowItem) => {
      if (item.kind === "hidden") {
        unhide(item.id)
      } else {
        await setArchived(item.id, false, item.server)
      }
    }

    const migrateLegacyHidden = (): boolean => {
      if (migrated.Get()) return true
      // Wait until the window has loaded sessions before marking the one-time
      // migration complete; otherwise a clean profile skips it permanently.
      if (Sessions.List().length === 0) return false
      const next = { ...readRecords() }
      const now = System.Now()
      for (const id of LEGACY_HIDDEN) {
        if (next[id]) continue
        const session = Sessions.Get(id)
        if (!session) continue
        next[id] = {
          id,
          server: normalizeServer(session.serverId),
          title: session.title || "Untitled session",
          directory: session.directory || "",
          mode: "reply",
          hiddenAt: now,
          messagesVersion: typeof session.messagesVersion === "number" ? session.messagesVersion : 0,
          sawBusy: false,
        }
      }
      hidden.Set(next)
      migrated.Set(true)
      return true
    }

    migrateLegacyHidden()
    pruneExpired(System.Now())
    syncOwners()
    task.spawn(() => loadArchivedOwners())
    Server.Connected.Connect((connected) => {
      if (connected) task.spawn(() => loadArchivedOwners())
    })
    Servers.Changed.Connect(() => {
      task.spawn(() => loadArchivedOwners())
    })

    hidden.Changed.Connect(() => {
      syncOwners()
      changed.Fire()
    })
    expanded.Changed.Connect(() => changed.Fire())

    Sessions.Changed.Connect((session) => {
      if (!migrated.Get() && migrateLegacyHidden()) {
        syncOwners()
        changed.Fire()
      }
      if (!session) return
      const record = readRecords()[session.id]
      if (!record || record.mode !== "reply") return
      const needsYou =
        session.status === "waiting-permission" ||
        session.status === "waiting-question" ||
        session.status === "error"
      const gotMessage =
        typeof session.messagesVersion === "number" &&
        session.messagesVersion !== record.messagesVersion &&
        !session.busy
      const finishedRun = !!record.sawBusy && !session.busy
      if (needsYou || gotMessage || finishedRun) {
        unhide(session.id)
      } else if (session.busy && !record.sawBusy) {
        updateRecords((next) => {
          const current = next[session.id]
          if (current) next[session.id] = { ...current, sawBusy: true }
        })
      }
    })

    const eventServer = (event: { serverId?: string; server?: string } | undefined): string =>
      normalizeServer(event?.serverId || event?.server || currentServer())

    Server.OnEvent("session.archived", { allServers: true }).Connect((event) => {
      const id = eventSessionId(event)
      if (id) {
        setArchivedInBucket(eventServer(event), id, true)
        unhide(id)
        syncOwners()
      }
      refresh()
    })
    Server.OnEvent("session.unarchived", { allServers: true }).Connect((event) => {
      const id = eventSessionId(event)
      if (id) {
        setArchivedInBucket(eventServer(event), id, false)
        syncOwners()
      }
      refresh()
    })
    Server.OnEvent("session.deleted", { allServers: true }).Connect((event) => {
      const id = eventSessionId(event)
      if (id) {
        for (const bucket of archivedByServer.values()) bucket.delete(id)
        recomputeArchivedOwned()
        unhide(id)
        syncOwners()
      }
      refresh()
    })

    const timer = setInterval(() => {
      const now = System.Now()
      const expired = pruneExpired(now)
      const hasTimed = Object.values(readRecords()).some((record) => record.mode === "timed")
      if (expired || hasTimed) changed.Fire()
    }, 15000)
    ctx.Disposing.Connect(() => clearInterval(timer))

    ctx.AddMenuItem({
      menu: "session.row",
      id: "archive",
      title: "Archive",
      icon: "archive",
      order: -70,
      run: (sessionId) => {
        if (!sessionId) return
        const session = resolveSession(sessionId)
        const server = normalizeServer(session?.serverId || currentServer())
        task.spawn(() => setArchived(sessionId, true, server))
      },
    })

    ctx.AddCommand({
      id: "archive-session",
      title: "Simple Archive: Archive current session",
      description: "Archive the session this window shows.",
      bind: "mod+alt+backspace",
      run: () => {
        const session = Sessions.Routed()
        if (!session) return
        const server = normalizeServer(session.serverId || currentServer())
        task.spawn(() => setArchived(session.id, true, server))
      },
    })

    ctx.AddSlot({
      at: "sidebar.footer",
      id: "hidden-group",
      render: (view, props) => {
        const currentServer = normalizeServer(props.server)
        const resource = Server.Resource<{ data?: ArchivedSession[] }>(
          ARCHIVE_PATH,
          changed.Version() + ":" + currentServer,
          { server: currentServer },
        )
        const now = System.Now()
        const records = readRecords()
        const isOpen = expanded.Get()

        const hiddenRows: RowItem[] = Object.values(records)
          .filter((record) => normalizeServer(record.server) === currentServer)
          .map((record) => ({
            key: "hidden:" + record.id,
            kind: "hidden" as const,
            id: record.id,
            server: normalizeServer(record.server),
            title: record.title || "Untitled session",
            directory: record.directory || "",
            mode: record.mode,
            until: record.until,
            closedAt: record.hiddenAt,
          }))

        const archivedRows: RowItem[] = (resource.json?.data || [])
          .filter((session) => session && session.parentID == null)
          .map((session) => ({
            key: "archived:" + session.id,
            kind: "archived" as const,
            id: session.id,
            server: currentServer,
            title: session.title || "Untitled session",
            directory: session.location?.directory || "",
            closedAt: toMs(session.time?.archived),
          }))

        const rows = [...hiddenRows, ...archivedRows].sort((a, b) => b.closedAt - a.closedAt)
        const version =
          changed.Version() +
          ":" +
          resource.generation +
          ":" +
          String(isOpen) +
          ":" +
          rows.map((row) => row.key + "/" + row.title + "/" + row.mode + "/" + row.until + "/" + row.closedAt).join(",")

        return view.Memo("hidden-group", version, () =>
          ui.col(GROUP_PROPS, [
            ui.collapsible(
              {
                key: HIDDEN_ANCHOR_KEY,
                title: "Hidden",
                icon: "archive",
                badge: String(rows.length),
                open: isOpen,
                arrow: "end",
                ghost: true,
                size: "small",
                onToggle: view.Handler((event) => {
                  expanded.Set(event.open ?? !isOpen)
                }),
              },
              rows.length
                ? rows.map((row) => {
                    const untilLabel =
                      row.kind === "hidden"
                        ? row.mode === "timed" && typeof row.until === "number"
                          ? formatUntil(row.until, now)
                          : row.mode === "reply"
                            ? "until reply"
                            : ""
                        : ""
                    const project = projectName(row.directory)
                    const restoreLabel = row.kind === "hidden" ? "Unhide session" : "Restore session"
                    return ui.row({ ...ROW_PROPS, key: row.key }, [
                      ui.col(LEFT_PROPS, [
                        ui.text(row.title, TITLE_LABEL),
                        ...(project ? [ui.text(project, DIRECTORY_LABEL)] : []),
                      ]),
                      ui.row(RIGHT_PROPS, [
                        ui.text(untilLabel, UNTIL_LABEL),
                        ui.iconButton({
                          icon: "outline-reset",
                          size: "small",
                          variant: "ghost",
                          label: restoreLabel,
                          help: restoreLabel,
                          onPress: view.Handler(() => {
                            task.spawn(() => restoreItem(row))
                          }),
                        }),
                      ]),
                    ])
                  })
                : [ui.text("No hidden sessions", { size: 11, color: "text-weak", px: 12, py: 4 })],
            ),
          ]),
        )
      },
    })
  }

  // Session Project: Change Project… in the session right-click menu.
  {
    const Server = ctx.GetService("Server")
    const Sessions = ctx.GetService("Sessions")
    const Dialog = ctx.GetService("Dialog")
    const Toast = ctx.GetService("Toast")
    const Servers = ctx.GetService("Servers")
    const Workspace = ctx.GetService("Workspace")

    const currentServer = (): string | undefined => {
      const key = Servers.Current()
      if (!key) return undefined
      return key === "sidecar" ? "local" : key
    }

    const findSession = (sessionId: string): ReturnType<typeof Sessions.Get> => {
      const own = Sessions.Get(sessionId)
      if (own) return own
      for (const session of Sessions.List({ server: "*" })) {
        if (session && session.id === sessionId) return session
      }
      for (const session of Sessions.Open()) {
        if (session && session.id === sessionId) return session
      }
      return null
    }

    const canPickDirectory = (session: ReturnType<typeof Sessions.Get>) => {
      if (!session?.serverId || session.serverId === "local" || session.serverId === "sidecar") return true
      const endpoint = Servers.Endpoint(session.serverId)
      return !endpoint || endpoint.sameMachine
    }

    const moveSession = async (
      sessionId: string,
      directory: string,
      label: string,
      options?: { server?: string },
    ) => {
      const moveRes = await Server.RequestAsync(
        "POST",
        "/api/session/" + Server.EncodeUri(sessionId) + "/move",
        { directory },
        options,
      )
      if (moveRes.ok || moveRes.status === 204) {
        Toast.Success("Session moved to " + label, directory)
        Server.Invalidate("/api/session")
      } else {
        Toast.Error("Could not move the session", moveRes.error || moveRes.text)
      }
    }

    const changeProject = async (
      sessionId: string,
      known: ReturnType<typeof Sessions.Get>,
      server?: string,
    ) => {
      const session = known || (server ? Sessions.Get(sessionId, server) : Sessions.Get(sessionId)) || findSession(sessionId)
      const resolvedServer = server || session?.serverId || currentServer()
      const options = resolvedServer ? { server: resolvedServer } : undefined

      const projectsRes = await Server.RequestAsync<ProjectInfo[]>("GET", "/api/project", undefined, options)
      if (!projectsRes.ok) {
        Toast.Error("Could not load projects", projectsRes.error || projectsRes.text)
        return
      }

      const projects = (Array.isArray(projectsRes.json) ? projectsRes.json : []).filter(
        (project) => project && project.id && project.canonical,
      )

      const currentId = session?.projectId
      const currentDir = normalizeSessionPath(session?.directory)
      const seenDirectories = new Set<string>()
      const targets: ProjectInfo[] = []
      for (const project of projects) {
        if (project.id === currentId) continue
        const directory = normalizeSessionPath(project.canonical)
        if (directory === currentDir || seenDirectories.has(directory)) continue
        seenDirectories.add(directory)
        targets.push(project)
      }
      targets.sort((a, b) => projectLabel(a).localeCompare(projectLabel(b)))

      const choices: DialogSelectOption[] = []
      if (canPickDirectory(session)) {
        choices.push({
          value: ADD_PROJECT_VALUE,
          label: "Add project…",
          description: "Pick an unlisted directory",
        })
      }
      for (const project of targets) {
        choices.push({
          value: project.id,
          label: projectLabel(project),
          description: project.canonical,
        })
      }
      if (choices.length === 0) {
        Toast.Info("No other projects", "There is no other project to move this session to.")
        return
      }

      const picked = await Dialog.SelectAsync({
        title: "Change Project",
        body: "Choose the project for \"" + (session?.title || "this session") + "\".",
        placeholder: "Search projects",
        options: choices,
      })
      if (!picked) return

      if (picked === ADD_PROJECT_VALUE) {
        const pickOptions: PickDirectoryOptionsWithStart = {
          title: "Change Project",
          directory: session?.directory || undefined,
        }
        const pickedDir = await Workspace.PickDirectoryAsync(pickOptions)
        if (!pickedDir) return
        const directory = pickedDir.trim()
        if (!directory) return
        if (normalizeSessionPath(directory) === currentDir) {
          Toast.Info("Already in this project", directory)
          return
        }
        await moveSession(sessionId, directory, sessionBasename(directory), options)
        return
      }

      const target = targets.find((project) => project.id === picked)
      if (!target) return
      await moveSession(sessionId, target.canonical, projectLabel(target), options)
    }

    ctx.AddMenuItem({
      menu: "session.row",
      id: "change-project",
      title: "Change Project…",
      order: -80,
      run: (sessionId) => {
        if (!sessionId) return
        const session = findSession(sessionId)
        const server = session?.serverId || currentServer()
        task.spawn(() => changeProject(sessionId, session, server))
      },
    })
  }

  // Default App Open: Open in Default App in the session panel tab strip.
  {
    const Layout = ctx.GetService("Layout")
    const System = ctx.GetService("System")
    const Server = ctx.GetService("Server")
    const Menu = ctx.GetService("Menu")
    const Toast = ctx.GetService("Toast")

    const openFile = (file: FileEntry) => {
      if (!System.OpenPath(file.path)) {
        Toast.Error("Could not open " + file.name + " in the default app", "The file may be missing, outside the workspace, or this server is not local.")
      }
    }

    const openFromMenu = (files: FileEntry[]) => {
      task.spawn(async () => {
        try {
          const picked = await Menu.OpenAsync({
            anchorKey: MENU_KEY,
            label: "Open in Default App",
            minWidth: 180,
            items: files.map((file) => ({ id: file.key, title: file.name })),
          })
          if (!picked) return
          const file = files.find((entry) => entry.key === picked)
          if (file) openFile(file)
        } catch (err) {
          Toast.Error("Could not open the default app menu", String(err))
        }
      })
    }

    ctx.AddSlot({
      at: "session.panel.end",
      id: "default-open",
      render: (view, props) => {
        const local = Server.IsLocal()
        const files = local ? readOpenFiles(Layout, props.sessionId) : []
        const version = local + ":" + (props.sessionId || "") + ":" + files.map((file) => file.key).join("|")
        if (files.length === 0) return null

        return view.Memo("default-open-panel-end", version, () =>
          ui.button({
            key: files.length > 1 ? MENU_KEY : BUTTON_KEY,
            text: files.length > 1 ? "Open in Default App" : "Open " + files[0].name + " in Default App",
            icon: "outline-arrow-up-right",
            size: "small",
            variant: "ghost",
            label: "Open in Default App",
            help:
              files.length > 1
                ? "Choose an open file to open in its default app"
                : "Open " + files[0].name + " in its default app",
            menuTrigger: files.length > 1,
            onPress: view.Handler(() => {
              if (files.length === 1) {
                openFile(files[0])
              } else {
                openFromMenu(files)
              }
            }),
          }),
        )
      },
    })
  }
})
