// "Trakt account" row on the Player page: connect, the code to enter, disconnect
import { CLASSES } from "../../../constants";
import type { TraktStatus } from "../../../interfaces/TraktTypes";
import { traktAPI } from "../../api/trakt";

const REDIRECT_URI = "urn:ietf:wg:oauth:2.0:oob";

let row: HTMLElement | null = null;
let status: TraktStatus | null = null;
let listening = false;
let busy = false;
let countdown: ReturnType<typeof setInterval> | null = null;
// shown until Trakt has something else to say
let hint: string | null = null;

const part = <T extends HTMLElement = HTMLElement>(name: string) => row!.querySelector<T>(`[data-trakt="${name}"]`)!;

function show(name: string, visible: boolean): void {
    part(name).style.display = visible ? "" : "none";
}

function update(next: TraktStatus): void {
    status = next;
    hint = null;
    render();
}

function renderCountdown(): void {
    const signIn = status?.signIn;
    if (!signIn) {
        if (countdown) clearInterval(countdown);
        countdown = null;
        return;
    }
    const seconds = Math.max(0, Math.round((signIn.expiresAt - Date.now()) / 1000));
    part("countdown").textContent = `The code works for another ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}.`;
}

// only changes what's there, so the input keeps its text and focus
function render(): void {
    if (!row) return;
    const signIn = status?.signIn ?? null;
    const connected = status?.connected ?? false;
    const setup = status !== null && !connected && !signIn;

    let description = "Checking...";
    if (setup) description = "Copy the movies in your library to your Trakt watchlist and see your watch history.";
    else if (signIn) description = "Open Trakt and enter this code to connect your account.";
    else if (connected) description = status!.username ? `Connected as ${status!.username}` : "Connected";
    part("description").textContent = description;

    const message = hint ?? status?.message ?? "";
    part("message").textContent = message;
    show("message", !!message);

    show("connect", setup);
    show("setup", setup);
    show("code-box", !!signIn);
    show("open", !!signIn);
    show("cancel", !!signIn);
    show("disconnect", connected && !signIn);
    part("connect").style.opacity = busy ? "0.5" : "";
    part("disconnect").style.opacity = busy ? "0.5" : "";

    // follow the saved ID, but not over something being typed
    const input = part<HTMLInputElement>("client-id");
    const saved = status?.clientId ?? "";
    if (input.dataset.saved !== saved) {
        input.dataset.saved = saved;
        input.value = saved;
    }

    part("code").textContent = signIn?.userCode ?? "";
    if (signIn && !countdown) countdown = setInterval(renderCountdown, 1000);
    renderCountdown();
}

async function once(action: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    render();
    try {
        await action();
    } finally {
        busy = false;
        render();
    }
}

function connect(): Promise<void> {
    const clientId = part<HTMLInputElement>("client-id").value.trim();
    return once(async () => {
        if (!clientId) {
            hint = "Paste your Trakt Client ID first.";
            return;
        }
        if (clientId !== status?.clientId) {
            const next = await traktAPI.setClientId(clientId);
            update(next);
            // not accepted, the message says why
            if (next.clientId !== clientId) return;
        }
        update(await traktAPI.connect());
    });
}

const actions: Record<string, () => unknown> = {
    "connect": connect,
    "new-app": () => traktAPI.openPage("new-app"),
    "open": () => traktAPI.openPage("verify"),
    "cancel": () => traktAPI.cancelConnect(),
    "disconnect": () => once(async () => update(await traktAPI.disconnect())),
};

function button(name: string, label: string): string {
    return `<div data-trakt="${name}" tabindex="0" role="button" title="${label}"
        class="${CLASSES.BUTTON} ${CLASSES.BUTTON_CONTAINER} button">${label}</div>`;
}

function listen(): void {
    if (listening) return;
    listening = true;
    traktAPI.onStatus(update);
    // a status that arrived meanwhile is newer
    void traktAPI.getStatus().then(first => { if (!status) update(first); });
}

export function createTraktRow(): HTMLElement {
    row = document.createElement("div");
    row.className = "enhanced-option";
    row.style.flexWrap = "wrap";
    row.innerHTML = `
        <div class="enhanced-option-heading">
            <div class="enhanced-option-label">Trakt Account</div>
            <div class="enhanced-option-description" data-trakt="description"></div>
            <div class="enhanced-option-description">OCRemio uses Trakt but is not endorsed or certified by Trakt.</div>
            <div class="enhanced-option-description" data-trakt="message" role="status" style="color: #ffd166;"></div>
        </div>
        <div class="enhanced-option-content">
            ${button("open", "Open Trakt")}
            ${button("cancel", "Cancel")}
            ${button("disconnect", "Disconnect")}
        </div>
        <div data-trakt="setup" style="flex-basis: 100%;">
            <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem;">
                <input data-trakt="client-id" type="text" placeholder="Trakt Client ID" aria-label="Trakt Client ID"
                    spellcheck="false" autocomplete="off"
                    style="flex: 1; min-width: 14rem; box-sizing: border-box; padding: 0.55rem 1rem; border-radius: 2rem; border: 1px solid rgba(255, 255, 255, 0.15); background: rgba(0, 0, 0, 0.25); color: var(--primary-foreground-color, #fff); font: inherit; font-size: 0.9rem;">
                ${button("connect", "Connect")}
            </div>
            <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; margin-top: 0.75rem;">
                <div class="enhanced-option-description" style="flex: 1; min-width: 16rem; margin: 0;">
                    Make a free app under My Apps on Trakt's developer site and paste its Client ID here. Trakt asks you to connect a GitHub account first. No client secret is needed. As the redirect URI enter exactly
                    <code style="user-select: all; -webkit-user-select: all; word-break: break-all;">${REDIRECT_URI}</code>
                </div>
                ${button("new-app", "Create Trakt app")}
            </div>
        </div>
        <div data-trakt="code-box" style="flex-basis: 100%; text-align: center;">
            <div data-trakt="code" style="font-family: ui-monospace, Consolas, monospace; font-size: 2.5rem; font-weight: 700; letter-spacing: 0.3rem; color: var(--primary-foreground-color, #fff); user-select: all; -webkit-user-select: all;"></div>
            <div class="enhanced-option-description" data-trakt="countdown"></div>
        </div>
    `;

    for (const [name, run] of Object.entries(actions)) {
        const element = part(name);
        element.addEventListener("click", () => void run());
        element.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                void run();
            }
        });
    }

    // Stremio has keyboard shortcuts, keep typing away from them
    const input = part<HTMLInputElement>("client-id");
    for (const type of ["keydown", "keyup", "keypress"] as const) {
        input.addEventListener(type, (e) => {
            e.stopPropagation();
            if (type !== "keydown") return;
            if (e.key === "Enter") void connect();
            else if (e.key === "Escape") input.blur();
        });
    }

    listen();
    render();
    return row;
}
