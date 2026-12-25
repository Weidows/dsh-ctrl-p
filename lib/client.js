/**
 * dsh-ctrl-p - browser half.
 *
 * One palette over two host stores: `sessions.list` and `workspaces.list`.
 * Ctrl+P is claimed before the browser's print dialog, and the overlay itself
 * rides the host's `shell.overlay` slot so it inherits the theme tokens and
 * renders inside the app root. Picking a row navigates through
 * `uiWorkspace.openSession()` (the same call the sidebar makes), never through
 * a URL guess.
 */
window.__ModuleLoader__.load({
	id: "dsh-ctrl-p",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const react = require("react");
		const h = react.createElement;
		const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = react;

		const NS = "dshCtrlP";
		const STYLE_ID = "dsh-ctrl-p-style";
		const ROW_LIMIT = 60;
		/** Sessions touched inside this window are pinned to the top of the list. */
		const HOT_WINDOW_MS = 24 * 60 * 60 * 1000;
		const REVEAL_CLASS = "dsh-ctrl-p-reveal";
		const EMPTY_SESSIONS = { phase: "ready", state: "idle", ids: [], byId: {} };
		const EMPTY_WORKSPACES = { phase: "ready", state: "idle", items: [] };

		const EN = {
			"palette.title": "Quick open",
			"palette.placeholder": "Search projects and sessions",
			"palette.empty": "No matching project or session",
			"palette.hint": "Enter to open \u00b7 Esc to close",
			"palette.project": "Project",
			"palette.session": "Session",
			"palette.count": "{n} results",
			"palette.openFailed": "Could not open that item",
			"palette.archived": "Archived",
			"palette.showArchived": "Include archived",
			"palette.showArchivedTitle": "Include archived sessions",
			"palette.time.now": "just now",
			"palette.time.minutes": "{n} min ago",
			"palette.time.hours": "{n} h ago",
			"palette.time.days": "{n} d ago",
			"palette.time.months": "{n} mo ago",
		};
		const ZH = {
			"palette.title": "\u5feb\u901f\u6253\u5f00",
			"palette.placeholder": "\u641c\u7d22\u9879\u76ee\u6216\u4f1a\u8bdd",
			"palette.empty": "\u6ca1\u6709\u5339\u914d\u7684\u9879\u76ee\u6216\u4f1a\u8bdd",
			"palette.hint": "Enter \u6253\u5f00 \u00b7 Esc \u5173\u95ed",
			"palette.project": "\u9879\u76ee",
			"palette.session": "\u4f1a\u8bdd",
			"palette.count": "{n} \u9879",
			"palette.openFailed": "\u65e0\u6cd5\u6253\u5f00\u6240\u9009\u9879",
			"palette.archived": "\u5df2\u5f52\u6863",
			"palette.showArchived": "\u542b\u5f52\u6863",
			"palette.showArchivedTitle": "\u5305\u542b\u5df2\u5f52\u6863\u7684\u4f1a\u8bdd",
			"palette.time.now": "\u521a\u521a",
			"palette.time.minutes": "{n} \u5206\u949f\u524d",
			"palette.time.hours": "{n} \u5c0f\u65f6\u524d",
			"palette.time.days": "{n} \u5929\u524d",
			"palette.time.months": "{n} \u4e2a\u6708\u524d",
		};

		const CSS = [
			".dsh-ctrl-p-backdrop{position:fixed;inset:0;z-index:1200;display:flex;align-items:flex-start;justify-content:center;padding:12vh 16px 16px;background:rgba(0,0,0,.55);}",
			// The wallpaper themes set --dsw-alias-bg-base to transparent, so the
			// panel takes its solid surface from bg-layer-2 and only falls back to
			// the base/Canvas colour when a theme does not define a layer token.
			".dsh-ctrl-p-panel{display:flex;flex-direction:column;width:min(760px,100%);max-height:68vh;overflow:hidden;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:12px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,Canvas));color:var(--dsw-alias-label-primary,CanvasText);box-shadow:0 18px 48px rgba(0,0,0,.45);}",
			".dsh-ctrl-p-field{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.28));}",
			".dsh-ctrl-p-glyph{display:inline-flex;flex:none;color:var(--dsw-alias-label-tertiary,inherit);}",
			".dsh-ctrl-p-input{flex:1;min-width:0;padding:4px 2px;border:none;background:transparent;outline:none;font:inherit;font-size:15px;line-height:22px;color:inherit;}",
			".dsh-ctrl-p-input::placeholder{color:var(--dsw-alias-label-tertiary,inherit);}",
			".dsh-ctrl-p-key{flex:none;padding:1px 6px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:6px;color:var(--dsw-alias-label-tertiary,inherit);font-size:11px;line-height:18px;}",
			".dsh-ctrl-p-toggle{flex:none;display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,inherit);font:inherit;font-size:11px;line-height:18px;white-space:nowrap;cursor:pointer;}",
			".dsh-ctrl-p-toggle:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.18));color:var(--dsw-alias-label-primary,inherit);}",
			".dsh-ctrl-p-toggle[aria-pressed=true]{border-color:var(--dsw-alias-label-primary,currentColor);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,inherit);}",
			".dsh-ctrl-p-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c8dff);outline-offset:1px;}",
			".dsh-ctrl-p-list{flex:1;min-height:0;margin:0;padding:6px;overflow-y:auto;list-style:none;}",
			".dsh-ctrl-p-row{display:flex;align-items:flex-start;gap:10px;padding:7px 8px;border-radius:8px;cursor:pointer;}",
			".dsh-ctrl-p-row.is-active{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.18));box-shadow:inset 2px 0 0 var(--dsw-alias-brand-primary,#4c8dff);}",
			".dsh-ctrl-p-kind{flex:none;min-width:42px;margin-top:1px;padding:1px 6px;border-radius:6px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-tertiary,inherit);font-size:11px;line-height:18px;text-align:center;}",
			".dsh-ctrl-p-kind[data-kind=workspace]{color:var(--dsw-alias-brand-primary,#4c8dff);}",
			".dsh-ctrl-p-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;}",
			".dsh-ctrl-p-head{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0;}",
			".dsh-ctrl-p-title{min-width:0;font-size:14px;line-height:20px;overflow-wrap:anywhere;}",
			".dsh-ctrl-p-badge{flex:none;padding:0 6px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:999px;color:var(--dsw-alias-label-tertiary,inherit);font-size:11px;line-height:16px;}",
			".dsh-ctrl-p-subtitle{color:var(--dsw-alias-label-tertiary,inherit);font-size:12px;line-height:18px;overflow-wrap:anywhere;}",
			".dsh-ctrl-p-time{flex:none;margin-left:auto;color:var(--dsw-alias-label-tertiary,inherit);font-size:11px;line-height:16px;white-space:nowrap;}",
			".dsh-ctrl-p-empty{padding:22px 12px;color:var(--dsw-alias-label-tertiary,inherit);font-size:13px;text-align:center;}",
			".dsh-ctrl-p-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 12px;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.28));color:var(--dsw-alias-label-tertiary,inherit);font-size:12px;line-height:18px;}",
			".dsh-ctrl-p-error{color:var(--dsw-alias-status-error,#b42318);}",
			// The sidebar row this palette just opened, flashed once so the eye can
			// find it in a long tree. The class is added and removed by `reveal`.
			".dsh-ctrl-p-reveal{animation:dsh-ctrl-p-reveal 1.4s ease-out;}",
			"@keyframes dsh-ctrl-p-reveal{0%{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 30%,transparent);}70%{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 14%,transparent);}100%{background:transparent;}}",
		].join("");

		function adoptStyles() {
			if (document.getElementById(STYLE_ID) !== null) return () => {};
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = CSS;
			document.head.appendChild(style);
			return () => style.remove();
		}

		function fmt(template, params) {
			return String(template).replace(/\{(\w+)\}/g, (_match, key) => (params[key] === undefined ? "{" + key + "}" : params[key]));
		}

		/** Optional service read: an absent service is an answer, not an error. */
		function safeGet(ctx, name) {
			try {
				const value = ctx.get(name);
				return value === undefined || value === null ? undefined : value;
			} catch {
				return undefined;
			}
		}

		function basename(value) {
			const text = String(value === undefined || value === null ? "" : value).replace(/[\\/]+$/, "");
			if (text === "") return String(value === undefined || value === null ? "" : value);
			const parts = text.split(/[\\/]/);
			const last = parts[parts.length - 1];
			return last === "" ? text : last;
		}

		/** The host mixes epoch milliseconds and ISO strings for the same field. */
		function toMillis(value) {
			if (typeof value === "number" && Number.isFinite(value)) return value;
			if (typeof value === "string" && value !== "") {
				const parsed = Date.parse(value);
				return Number.isFinite(parsed) ? parsed : 0;
			}
			return 0;
		}

		/** Coarse recency label: minutes, hours, days, then months. */
		function relativeTime(ms, now, t) {
			if (!Number.isFinite(ms) || ms <= 0) return "";
			const diff = Math.max(0, now - ms);
			const minute = 60 * 1000;
			const hour = 60 * minute;
			const day = 24 * hour;
			if (diff < minute) return t("palette.time.now");
			if (diff < hour) return fmt(t("palette.time.minutes"), { n: Math.floor(diff / minute) });
			if (diff < day) return fmt(t("palette.time.hours"), { n: Math.floor(diff / hour) });
			if (diff < 30 * day) return fmt(t("palette.time.days"), { n: Math.floor(diff / day) });
			return fmt(t("palette.time.months"), { n: Math.floor(diff / (30 * day)) });
		}

		/** The sidebar row for one host key (`session:<id>` / `workspace:<id>`). */
		function findSidebarRow(key) {
			if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return null;
			const rows = document.querySelectorAll("[data-row-key]");
			for (const row of rows) if (row.getAttribute("data-row-key") === key) return row;
			return null;
		}

		/** Open one collapsed workspace row so its session rows mount. */
		function expandSidebarRow(row) {
			if (row === null) return false;
			if (row.getAttribute("aria-expanded") !== "false") return false;
			try {
				// A native click reaches React's delegated root listener, which is
				// more reliable than reaching into the element's private props.
				row.click();
				return true;
			} catch {
				return false;
			}
		}

		/**
		 * The "show the rest" row a project renders when its watermark hides part of
		 * its sessions. A revealed session past that watermark has no row until this
		 * one is opened, so the reveal has to find it as well.
		 */
		function findOverflowRow(workspaceKey) {
			if (typeof workspaceKey !== "string" || workspaceKey.indexOf("workspace:") !== 0) return null;
			return findSidebarRow("overflow:" + workspaceKey.slice("workspace:".length));
		}

		/** Scroll one sidebar row into view and flash it once. */
		function flashSidebarRow(row) {
			if (row === null) return;
			if (typeof row.scrollIntoView === "function") row.scrollIntoView({ block: "center" });
			// The host owns `className` on these rows, so a re-render wipes any class the
			// flash adds. A Web Animation lives on the element itself and survives it, so
			// the highlight is always seen; the class below stays as the fallback.
			if (typeof row.animate === "function") {
				try {
					row.animate(
						[
							{ backgroundColor: "rgba(76,141,255,.34)" },
							{ backgroundColor: "rgba(76,141,255,.16)", offset: 0.7 },
							{ backgroundColor: "rgba(76,141,255,0)" },
						],
						{ duration: 1400, easing: "ease-out" },
					);
					return;
				} catch {
					/* fall back to the class-based flash */
				}
			}
			if (row.classList === undefined) return;
			row.classList.remove(REVEAL_CLASS);
			row.classList.add(REVEAL_CLASS);
			window.setTimeout(() => row.classList.remove(REVEAL_CLASS), 1500);
		}

		/**
		 * Point the sidebar at the row this palette just opened. Navigation is
		 * asynchronous and a collapsed project renders no session rows at all, so the
		 * lookup retries, opens the project once, then raises that project's session
		 * watermark ("show the rest") when the row is still hidden behind it, and
		 * finally settles for flashing the project row instead of doing nothing.
		 */
		function revealInSidebar(key, workspaceKey) {
			const primary = typeof key === "string" && key !== "" ? key : undefined;
			const fallback = typeof workspaceKey === "string" && workspaceKey !== "" ? workspaceKey : undefined;
			if (primary === undefined && fallback === undefined) return;
			// Picking a project lands on that project's own header; picking a session
			// lands inside a project. Both need the project unfolded, so the two cases
			// share one state machine and differ only in the row they finally flash.
			const isProject = primary !== undefined && primary.indexOf("workspace:") === 0;
			let attempts = 0;
			let projectOpened = false;
			let overflowClicks = 0;
			const step = () => {
				const row = primary === undefined ? null : findSidebarRow(primary);
				if (row !== null) {
					// A folded project header is itself the landing target, so it is opened
					// first and flashed after: flashing it closed looked like nothing had
					// happened at all.
					if (isProject && !projectOpened && expandSidebarRow(row)) {
						projectOpened = true;
						window.setTimeout(step, 160);
						return;
					}
					flashSidebarRow(row);
					return;
				}
				// A session inside a folded project has no row at all, so its project is
				// opened once after the host has had a couple of renders to mount the
				// list. The flag is set either way: the row was found, nothing is left to
				// open, and the retries must not click it over and over.
				if (!projectOpened && fallback !== undefined && attempts >= 2) {
					const projectRow = findSidebarRow(fallback);
					if (projectRow !== null) {
						expandSidebarRow(projectRow);
						projectOpened = true;
						window.setTimeout(step, 160);
						return;
					}
				}
				// An opened project still hides the sessions past its watermark, so the
				// reveal keeps raising that project's "show the rest" while the row is
				// missing. The button carries its own state: only a closed one raises the
				// watermark, clicking an open one would fold the list back.
				if (projectOpened && fallback !== undefined && attempts > 0 && attempts % 3 === 0 && overflowClicks < 8) {
					const overflow = findOverflowRow(fallback);
					if (overflow !== null && overflow.getAttribute("aria-expanded") === "false") {
						overflowClicks += 1;
						overflow.click();
					}
				}
				attempts += 1;
				if (attempts < 40) {
					window.setTimeout(step, 100);
					return;
				}
				flashSidebarRow(fallback === undefined ? null : findSidebarRow(fallback));
			};
			window.setTimeout(step, 60);
		}

		/**
		 * Score one query term against one piece of text. A substring hit beats a
		 * scattered subsequence, and a hit at a path or word boundary beats one
		 * buried mid-token; -1 means the term does not match at all.
		 */
		function fuzzyScore(term, text) {
			if (typeof text !== "string" || text === "") return -1;
			const haystack = text.toLowerCase();
			const at = haystack.indexOf(term);
			if (at >= 0) {
				const boundary = at === 0 || /[\s/\\_.\-:]/.test(haystack.charAt(at - 1));
				return 120 - Math.min(60, at) + (boundary ? 40 : 0) + Math.min(30, term.length * 4);
			}
			let cursor = 0;
			let score = 0;
			let previous = -1;
			for (let index = 0; index < haystack.length && cursor < term.length; index += 1) {
				if (haystack.charAt(index) !== term.charAt(cursor)) continue;
				score += previous >= 0 && index - previous === 1 ? 6 : 2;
				previous = index;
				cursor += 1;
			}
			return cursor === term.length ? score : -1;
		}

		/** Session ids the host's workspace snapshot reports as archived. */
		function archivedIdsOf(workspacesSnapshot) {
			return new Set(
				workspacesSnapshot !== undefined && workspacesSnapshot !== null && Array.isArray(workspacesSnapshot.archivedSessionIds)
					? workspacesSnapshot.archivedSessionIds.filter((id) => typeof id === "string")
					: [],
			);
		}

		/** Every openable row, in the host's own recency order for sessions. */
		function collectItems(sessionsSnapshot, workspacesSnapshot, showArchived, now) {
			const items = [];
			const archivedIds = archivedIdsOf(workspacesSnapshot);
			const sessionTime = new Map();
			const workspaceOfSession = new Map();
			// The sidebar row key of each session's project, so a reveal can expand a
			// collapsed project before it looks for the session row inside it.
			const workspaceKeyOfSession = new Map();
			const workspaces = workspacesSnapshot !== undefined && Array.isArray(workspacesSnapshot.items) ? workspacesSnapshot.items : [];
			for (const workspace of workspaces) {
				if (workspace === null || typeof workspace !== "object") continue;
				const path = typeof workspace.path === "string" ? workspace.path : "";
				if (path === "") continue;
				const workspaceKey = "workspace:" + (typeof workspace.workspaceId === "string" && workspace.workspaceId !== "" ? workspace.workspaceId : path);
				for (const sessionId of Array.isArray(workspace.sessionIds) ? workspace.sessionIds : []) {
					if (typeof sessionId === "string" && sessionId !== "" && !workspaceOfSession.has(sessionId)) workspaceOfSession.set(sessionId, path);
					if (typeof sessionId === "string" && sessionId !== "" && !workspaceKeyOfSession.has(sessionId)) workspaceKeyOfSession.set(sessionId, workspaceKey);
				}
			}

			const byId = sessionsSnapshot !== undefined && sessionsSnapshot.byId !== undefined && sessionsSnapshot.byId !== null ? sessionsSnapshot.byId : {};
			const ids = sessionsSnapshot !== undefined && Array.isArray(sessionsSnapshot.ids) ? sessionsSnapshot.ids : [];
			const ordered = [];
			const seen = new Set();
			for (const id of ids) {
				if (typeof id !== "string" || id === "" || seen.has(id) || byId[id] === undefined) continue;
				seen.add(id);
				ordered.push(id);
			}
			for (const id of Object.keys(byId)) {
				if (seen.has(id)) continue;
				seen.add(id);
				ordered.push(id);
			}
			for (const id of ordered) {
				const entry = byId[id];
				if (entry === null || typeof entry !== "object") continue;
				// A subagent child is addressed through its parent's transport, not by
				// a plain session id, so the palette leaves those to the sidebar.
				if (entry.origin === "subagent") continue;
				const title = typeof entry.displayTitle === "string" && entry.displayTitle !== "" ? entry.displayTitle : id;
				const cwd = typeof entry.cwd === "string" ? entry.cwd : "";
				const subtitle = workspaceOfSession.get(id) ?? cwd;
				// The sidebar renders this same field as "20 小时" / "7 天", so the
				// palette labels a row from the host's own activity timestamp.
				const updatedAt = toMillis(entry.updatedAt) || toMillis(entry.createdAt);
				sessionTime.set(id, updatedAt);
				const archived = archivedIds.has(id);
				// Archived sessions stay out of the list unless the user opts in
				// from the palette's own toggle.
				if (archived && showArchived !== true) continue;
				items.push({
					key: "session:" + id,
					kind: "session",
					title,
					subtitle,
					sessionId: id,
					archived,
					updatedAt,
					hot: updatedAt > 0 && now - updatedAt <= HOT_WINDOW_MS,
					workspaceKey: workspaceKeyOfSession.get(id),
				});
			}

			for (const workspace of workspaces) {
				if (workspace === null || typeof workspace !== "object") continue;
				const path = typeof workspace.path === "string" ? workspace.path : "";
				if (path === "") continue;
				const name = basename(path);
				const members = Array.isArray(workspace.sessionIds) ? workspace.sessionIds.slice() : [];
				// A project is as recent as its newest member session.
				let updatedAt = 0;
				for (const id of members) {
					const time = sessionTime.get(id);
					if (typeof time === "number" && time > updatedAt) updatedAt = time;
				}
				items.push({
					key: "workspace:" + (typeof workspace.workspaceId === "string" && workspace.workspaceId !== "" ? workspace.workspaceId : path),
					kind: "workspace",
					title: name,
					subtitle: path,
					workspaceId: typeof workspace.workspaceId === "string" ? workspace.workspaceId : undefined,
					sessionIds: members,
					updatedAt,
					// The project row a session reveal expands: a project the user collapsed
					// has no session rows, so a picked project must name its own row.
					workspaceKey: "workspace:" + (typeof workspace.workspaceId === "string" && workspace.workspaceId !== "" ? workspace.workspaceId : path),
				});
			}
			return items;
		}

		/**
		 * Rank rows for the typed query. With no query, sessions active inside the
		 * last day pin first (newest first), then projects, then the rest of the
		 * session history in the host's own order.
		 */
		function rankItems(items, query) {
			const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
			if (terms.length === 0) {
				// Sessions touched inside the last day pin to the top, newest first; the
				// projects follow, then the remaining history in the host's own order.
				const hot = items
					.filter((item) => item.kind === "session" && item.hot === true)
					.sort((left, right) => right.updatedAt - left.updatedAt);
				const hotKeys = new Set(hot.map((item) => item.key));
				const projects = items.filter((item) => item.kind === "workspace");
				const rest = items.filter((item) => item.kind === "session" && !hotKeys.has(item.key));
				return hot.concat(projects, rest).slice(0, ROW_LIMIT);
			}
			const scored = [];
			for (let index = 0; index < items.length; index += 1) {
				const item = items[index];
				let total = 0;
				let matched = true;
				for (const term of terms) {
					const titleScore = fuzzyScore(term, item.title);
					const subtitleScore = fuzzyScore(term, item.subtitle);
					if (titleScore < 0 && subtitleScore < 0) {
						matched = false;
						break;
					}
					total += Math.max(titleScore, subtitleScore * 0.55);
				}
				if (!matched) continue;
				scored.push({ item, index, score: total });
			}
			scored.sort((left, right) => right.score - left.score || left.index - right.index);
			return scored.slice(0, ROW_LIMIT).map((entry) => entry.item);
		}

		/**
		 * The one call the host sidebar makes when a session row is clicked.
		 * @returns the sidebar row key this open produced, or undefined when no
		 * service could open the session.
		 */
		function openSession(ctx, sessionId) {
			if (typeof sessionId !== "string" || sessionId === "") return undefined;
			const candidates = [safeGet(ctx, "uiWorkspace"), safeGet(ctx, "workspaces"), safeGet(ctx, "sessions")];
			for (const service of candidates) {
				if (service === undefined || typeof service.openSession !== "function") continue;
				service.openSession(sessionId);
				return "session:" + sessionId;
			}
			for (const service of candidates) {
				if (service === undefined || typeof service.open !== "function") continue;
				service.open(sessionId);
				return "session:" + sessionId;
			}
			return undefined;
		}

		/**
		 * Open a Session the host reports as archived. The plain `openSession` call
		 * does not stick for these: the sidebar's navigation watcher clears a current
		 * view whose Session is archived, so the load reverts on the next list tick
		 * and the pick looks like it did nothing. Unarchive first, wait for the list
		 * to agree, then open the same call the sidebar makes.
		 * @returns true when this archived path was taken; `done` receives the row
		 * key the open produced, or undefined when the Session could not be opened.
		 */
		function unarchiveThenOpen(ctx, sessionId, done) {
			if (typeof sessionId !== "string" || sessionId === "") return false;
			for (const service of [safeGet(ctx, "uiWorkspace"), safeGet(ctx, "workspaces")]) {
				if (service === undefined || typeof service.unarchiveSession !== "function") continue;
				let pending;
				try {
					pending = service.unarchiveSession(sessionId);
				} catch (failure) {
					console.error("[dsh-ctrl-p] unarchive failed:", failure);
					return false;
				}
				// The archive flag lives in the host's Workspace list snapshot, which only
				// clears after the server broadcasts the change: opening before that lands
				// is what gets dropped.
				const reopen = (attempts) => {
					const workspaces = safeGet(ctx, "workspaces");
					let snapshot;
					try {
						snapshot = workspaces !== undefined && workspaces.list !== undefined ? workspaces.list.getSnapshot() : undefined;
					} catch {
						snapshot = undefined;
					}
					if (snapshot === undefined || !archivedIdsOf(snapshot).has(sessionId)) {
						done(openSession(ctx, sessionId));
						return;
					}
					// Still flagged archived after two seconds: opening now would only be
					// dropped again, so report the failure instead of a silent no-op.
					if (attempts >= 40) {
						done(undefined);
						return;
					}
					window.setTimeout(() => reopen(attempts + 1), 50);
				};
				if (pending !== null && typeof pending === "object" && typeof pending.then === "function") {
					pending.then(
						() => reopen(0),
						(failure) => {
							console.error("[dsh-ctrl-p] unarchive failed:", failure);
							// Still archived, so the host would drop any view opened now.
							done(undefined);
						},
					);
					return true;
				}
				reopen(0);
				return true;
			}
			return false;
		}

		/** A project row opens its most recent member session; a sessionless one is connected. */
		function openWorkspace(ctx, workspace) {
			const archivedIds = archivedIdsOf((() => {
				const service = safeGet(ctx, "workspaces");
				if (service === undefined || service.list === undefined) return undefined;
				try {
					return service.list.getSnapshot();
				} catch {
					return undefined;
				}
			})());
			// Prefer a live member: archived ones stay out of a project jump.
			const members = (Array.isArray(workspace.sessionIds) ? workspace.sessionIds : []).filter((id) => !archivedIds.has(id));
			// The host order puts the most recently active session first; a project
			// row should land there rather than on an arbitrary member.
			let order = [];
			const sessions = safeGet(ctx, "sessions");
			try {
				const snapshot = sessions !== undefined && sessions.list !== undefined ? sessions.list.getSnapshot() : undefined;
				if (snapshot !== undefined && snapshot !== null && Array.isArray(snapshot.ids)) order = snapshot.ids;
			} catch {
				order = [];
			}
			for (const id of order) {
				if (!members.includes(id)) continue;
				const revealed = openSession(ctx, id);
				if (revealed !== undefined) return revealed;
			}
			for (let index = members.length - 1; index >= 0; index -= 1) {
				const revealed = openSession(ctx, members[index]);
				if (revealed !== undefined) return revealed;
			}
			if (typeof workspace.workspaceId !== "string" || workspace.workspaceId === "") return undefined;
			for (const service of [safeGet(ctx, "uiWorkspace"), safeGet(ctx, "workspaces")]) {
				if (service === undefined || typeof service.connectWorkspace !== "function") continue;
				const pending = service.connectWorkspace(workspace.workspaceId);
				if (pending !== null && typeof pending === "object" && typeof pending.then === "function") {
					pending.then(
						(sessionId) => {
							if (typeof sessionId === "string") openSession(ctx, sessionId);
						},
						(error) => console.error("[dsh-ctrl-p] connect workspace failed:", error),
					);
				}
				// The session id only exists once the connect resolves, so the caller
				// reveals the project row rather than a row that is not there yet.
				return "workspace:" + workspace.workspaceId;
			}
			return undefined;
		}

		function createOpenStore() {
			let open = false;
			let showArchived = false;
			const listeners = new Set();
			const emit = () => {
				for (const listener of [...listeners]) listener();
			};
			return {
				isOpen: () => open,
				isShowingArchived: () => showArchived,
				subscribe: (listener) => {
					listeners.add(listener);
					return () => {
						listeners.delete(listener);
					};
				},
				set: (value) => {
					const next = value === true;
					if (open === next) return;
					open = next;
					emit();
				},
				setShowArchived: (value) => {
					const next = value === true;
					if (showArchived === next) return;
					showArchived = next;
					emit();
				},
			};
		}

		function searchIcon(size) {
			return h(
				"svg",
				{ width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false" },
				h("circle", { key: "a", cx: 7, cy: 7, r: 4.4 }),
				h("path", { key: "b", d: "M10.3 10.3 14 14" }),
			);
		}

		/** Mounts the palette body only while the palette is open, so each open starts clean. */
		function Palette(props) {
			const open = useSyncExternalStore(props.store.subscribe, props.store.isOpen);
			if (!open) return null;
			return h(PaletteBody, props);
		}

		function PaletteBody(props) {
			const { ctx, store, t } = props;
			const [query, setQuery] = useState("");
			const [index, setIndex] = useState(0);
			const [error, setError] = useState(undefined);
			const inputRef = useRef(null);
			const activeRowRef = useRef(null);
			const showArchived = useSyncExternalStore(store.subscribe, store.isShowingArchived);

			const subscribeSessions = useCallback((listener) => ctx.sessions.list.subscribe(listener), [ctx]);
			const readSessions = useCallback(() => ctx.sessions.list.getSnapshot() ?? EMPTY_SESSIONS, [ctx]);
			const subscribeWorkspaces = useCallback(
				(listener) => {
					const service = safeGet(ctx, "workspaces");
					if (service === undefined || service.list === undefined || typeof service.list.subscribe !== "function") return () => {};
					return service.list.subscribe(listener);
				},
				[ctx],
			);
			const readWorkspaces = useCallback(() => {
				const service = safeGet(ctx, "workspaces");
				if (service === undefined || service.list === undefined) return EMPTY_WORKSPACES;
				return service.list.getSnapshot() ?? EMPTY_WORKSPACES;
			}, [ctx]);
			const subscribeLocale = useCallback(
				(listener) => (ctx.locale !== undefined && typeof ctx.locale.subscribe === "function" ? ctx.locale.subscribe(listener) : () => {}),
				[ctx],
			);
			const readLocale = useCallback(() => {
				if (ctx.locale === undefined || typeof ctx.locale.getSnapshot !== "function") return "";
				return String(ctx.locale.getSnapshot().active ?? "");
			}, [ctx]);

			const sessionsSnapshot = useSyncExternalStore(subscribeSessions, readSessions);
			const workspacesSnapshot = useSyncExternalStore(subscribeWorkspaces, readWorkspaces);
			useSyncExternalStore(subscribeLocale, readLocale);

			// One clock reading per snapshot keeps every row's label consistent within
			// a render pass, and refreshes when the host list changes.
			const now = useMemo(() => Date.now(), [sessionsSnapshot, workspacesSnapshot]);
			const items = useMemo(
				() => rankItems(collectItems(sessionsSnapshot, workspacesSnapshot, showArchived, now), query),
				[sessionsSnapshot, workspacesSnapshot, query, showArchived, now],
			);
			const activeIndex = items.length === 0 ? -1 : Math.min(index, items.length - 1);
			const close = useCallback(() => store.set(false), [store]);

			useEffect(() => {
				const previous = document.activeElement;
				const input = inputRef.current;
				if (input !== null) {
					input.focus();
					input.select();
				}
				return () => {
					if (previous instanceof HTMLElement && typeof previous.focus === "function") previous.focus();
				};
			}, []);

			useEffect(() => setIndex(0), [query, showArchived]);

			useEffect(() => {
				const row = activeRowRef.current;
				if (row !== null && typeof row.scrollIntoView === "function") row.scrollIntoView({ block: "nearest" });
			}, [activeIndex, items.length]);

			const choose = (item) => {
				if (item === undefined) return;
				// An archived Session is unarchived first: the host clears any current
				// view whose Session is archived, so a straight open reverts at once.
				if (item.kind === "session" && item.archived === true
					&& unarchiveThenOpen(ctx, item.sessionId, (revealed) => {
						if (revealed === undefined) {
							setError(t("palette.openFailed"));
							return;
						}
						close();
						revealInSidebar(revealed, item.workspaceKey);
					})) return;
				let revealed;
				try {
					revealed = item.kind === "workspace" ? openWorkspace(ctx, item) : openSession(ctx, item.sessionId);
				} catch (failure) {
					console.error("[dsh-ctrl-p] open failed:", failure);
					revealed = undefined;
				}
				if (revealed === undefined) {
					setError(t("palette.openFailed"));
					return;
				}
				close();
				// Once the palette is out of the way, walk the sidebar to the row this
				// open produced and flash it, so a long tree still shows the landing.
				revealInSidebar(revealed, item.workspaceKey);
			};

			const onKeyDown = (event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					event.stopPropagation();
					close();
					return;
				}
				if (event.key === "ArrowDown" || event.key === "ArrowUp") {
					event.preventDefault();
					if (items.length === 0) return;
					const delta = event.key === "ArrowDown" ? 1 : -1;
					setIndex((current) => {
						const base = Math.min(current, items.length - 1);
						return (base + delta + items.length) % items.length;
					});
					return;
				}
				if (event.key === "Enter") {
					event.preventDefault();
					if (activeIndex >= 0) choose(items[activeIndex]);
				}
			};

			const rows = items.map((item, position) =>
				h(
					"div",
					{
						key: item.key,
						id: "dsh-ctrl-p-item-" + position,
						role: "option",
						"aria-selected": position === activeIndex,
						className: "dsh-ctrl-p-row" + (position === activeIndex ? " is-active" : ""),
						ref: position === activeIndex ? activeRowRef : undefined,
						onMouseMove: () => {
							if (position !== activeIndex) setIndex(position);
						},
						onMouseDown: (event) => event.preventDefault(),
						onClick: () => choose(item),
					},
					h("span", { key: "kind", className: "dsh-ctrl-p-kind", "data-kind": item.kind }, t(item.kind === "workspace" ? "palette.project" : "palette.session")),
					h(
						"span",
						{ key: "body", className: "dsh-ctrl-p-body" },
						h(
							"span",
							{ key: "head", className: "dsh-ctrl-p-head" },
							h("span", { key: "title", className: "dsh-ctrl-p-title" }, item.title),
							item.archived === true ? h("span", { key: "archived", className: "dsh-ctrl-p-badge" }, t("palette.archived")) : null,
							relativeTime(item.updatedAt, now, t) === ""
								? null
								: h("span", { key: "time", className: "dsh-ctrl-p-time", title: new Date(item.updatedAt).toLocaleString() }, relativeTime(item.updatedAt, now, t)),
						),
						item.subtitle === "" ? null : h("span", { key: "subtitle", className: "dsh-ctrl-p-subtitle" }, item.subtitle),
					),
				),
			);

			return h(
				"div",
				{
					className: "dsh-ctrl-p-backdrop",
					onMouseDown: (event) => {
						if (event.target === event.currentTarget) close();
					},
				},
				h(
					"div",
					{ className: "dsh-ctrl-p-panel", role: "dialog", "aria-modal": "true", "aria-label": t("palette.title") },
					h(
						"div",
						{ className: "dsh-ctrl-p-field" },
						h("span", { key: "glyph", className: "dsh-ctrl-p-glyph", "aria-hidden": "true" }, searchIcon(16)),
						h("input", {
							key: "input",
							ref: inputRef,
							className: "dsh-ctrl-p-input",
							type: "text",
							value: query,
							placeholder: t("palette.placeholder"),
							spellCheck: false,
							autoComplete: "off",
							role: "combobox",
							"aria-expanded": "true",
							"aria-controls": "dsh-ctrl-p-list",
							"aria-activedescendant": activeIndex < 0 ? undefined : "dsh-ctrl-p-item-" + activeIndex,
							onChange: (event) => {
								setQuery(event.target.value);
								setError(undefined);
							},
							onKeyDown,
						}),
						h(
							"button",
							{
								key: "archived-toggle",
								type: "button",
								className: "dsh-ctrl-p-toggle",
								"aria-pressed": showArchived,
								title: t("palette.showArchivedTitle"),
								onMouseDown: (event) => event.preventDefault(),
								onClick: () => {
									store.setShowArchived(!showArchived);
									setIndex(0);
								},
							},
							t("palette.showArchived"),
						),
						h("span", { key: "key", className: "dsh-ctrl-p-key" }, "Ctrl+P"),
					),
					items.length === 0
						? h("div", { key: "empty", className: "dsh-ctrl-p-empty" }, t("palette.empty"))
						: h("div", { key: "list", id: "dsh-ctrl-p-list", className: "dsh-ctrl-p-list", role: "listbox", "aria-label": t("palette.title") }, rows),
					h(
						"div",
						{ key: "footer", className: "dsh-ctrl-p-footer" },
						h("span", { key: "hint" }, t("palette.hint")),
						error === undefined
							? h("span", { key: "count" }, fmt(t("palette.count"), { n: items.length }))
							: h("span", { key: "error", className: "dsh-ctrl-p-error", role: "alert" }, error),
					),
				),
			);
		}

		function apply(ctx) {
			ctx.effect(adoptStyles, "dsh-ctrl-p: styles");

			let translate = (key) => (EN[key] === undefined ? key : EN[key]);
			const t = (key, params) => {
				const value = translate(key);
				return params === undefined ? value : fmt(value, params);
			};
			ctx.effect(() => {
				const offDict = ctx.locale.register(NS, { en: EN, zh: ZH });
				const bound = ctx.locale.bind(NS);
				translate = (key) => bound(key);
				return () => {
					translate = (key) => (EN[key] === undefined ? key : EN[key]);
					if (typeof offDict === "function") offDict();
				};
			}, "dsh-ctrl-p: dictionaries");

			const store = createOpenStore();

			// Ctrl+P is the browser's print shortcut: claim it in the capture phase so
			// the palette always wins, and keep the same key from closing itself.
			ctx.effect(() => {
				const onKeyDown = (event) => {
					if (event.defaultPrevented || event.isComposing === true) return;
					if (!(event.ctrlKey === true || event.metaKey === true) || event.altKey === true || event.shiftKey === true) return;
					if (String(event.key).toLowerCase() !== "p") return;
					event.preventDefault();
					if (store.isOpen()) {
						const active = document.activeElement;
						if (active !== null && typeof active.select === "function" && active.classList !== undefined && active.classList.contains("dsh-ctrl-p-input")) active.select();
						return;
					}
					store.set(true);
				};
				document.addEventListener("keydown", onKeyDown, true);
				return () => document.removeEventListener("keydown", onKeyDown, true);
			}, "dsh-ctrl-p: Ctrl+P shortcut");

			// `slots.inject` waits for the shell's own declaration and re-registers when
			// it collapses; the returned disposer is owned by this activation's effect.
			ctx.effect(
				() =>
					ctx.slots.inject("shell.overlay", () =>
						ctx.slots.register(
							{ name: "shell.overlay", id: "dsh-ctrl-p", order: 60, registrant: "dsh-ctrl-p", inject: () => ({ ctx, store, t }) },
							Palette,
						),
					),
				"dsh-ctrl-p: palette slot",
			);
		}

		exports.apply = apply;
		exports.inject = ["slots", "sessions", "locale"];
		return module.exports;
	},
});
