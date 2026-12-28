// Rest the mouse on a poster and a card opens over it: trailer on top, then the title, its
// description and buttons. Built on Stremio's poster links, wherever they are.
import { getLogger } from "../../../utils/logger";
import { isInLibrary, readLibrary } from "../libraryItems";
import { CardInfo, PosterLink, cardWidth, detailHash, parsePosterLink, placeCard } from "./cardData";
import { getHoverDelay, getTrailerVolume, isHoverCardsEnabled, isHoverTrailersEnabled, isTrailerMuted, setTrailerMuted } from "./cardSettings";
import { CARD_ID, CARD_STYLES, ICONS } from "./cardStyles";
import { loadTitle, setInLibrary } from "./titleInfo";
import { Trailer, playTrailer } from "./trailer";

const logger = getLogger("HoverCards");
const STYLE_ID = "ocremio-hover-card-style";
// the hash at the end changes with every Stremio update
const POSTER = 'a[class*="meta-item-link-"], a[class*="meta-item-container-"]';
const LIBRARY_TIMEOUT_MS = 4000;

interface Hover {
    poster: HTMLElement;
    link: PosterLink;
    timer: ReturnType<typeof setTimeout>;
}

interface OpenCard {
    element: HTMLElement;
    trailer: Trailer | null;
}

let hover: Hover | null = null;
let card: OpenCard | null = null;
// no card for this one until the mouse has left it
let skipped: HTMLElement | null = null;
const mouse = { x: 0, y: 0 };

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, content = ""): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = content;
    return element;
}

function iconButton(className: string, icon: string, label: string, onClick: () => void): HTMLButtonElement {
    const button = make("button", className);
    button.type = "button";
    button.innerHTML = icon;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", (e) => {
        e.stopPropagation();
        onClick();
    });
    return button;
}

function closeCard(): void {
    if (!card) return;
    card.trailer?.destroy();
    card.element.remove();
    card = null;
}

function stopHover(): void {
    if (hover) clearTimeout(hover.timer);
    hover = null;
}

function closeAll(): void {
    stopHover();
    closeCard();
}

function go(hash: string): void {
    closeAll();
    location.hash = hash;
}

const inLibrary = (id: string): boolean => isInLibrary(readLibrary().get(id));

function libraryButton(info: CardInfo): HTMLButtonElement {
    let busy = false;
    const button = iconButton("ohc-round", "", "", () => void toggle());
    const render = (added: boolean) => {
        const label = added ? "Remove from Library" : "Add to Library";
        button.innerHTML = added ? ICONS.check : ICONS.plus;
        button.title = label;
        button.setAttribute("aria-label", label);
    };
    const toggle = async () => {
        if (busy) return;
        busy = true;
        const add = !inLibrary(info.id);
        render(add);
        try {
            await setInLibrary(info, add);
            for (const end = Date.now() + LIBRARY_TIMEOUT_MS; inLibrary(info.id) !== add && Date.now() < end;) {
                await new Promise(resolve => setTimeout(resolve, 150));
            }
        } catch (err) {
            logger.warn(`Could not change the library: ${err}`);
        }
        // what really happened
        render(inLibrary(info.id));
        busy = false;
    };
    render(inLibrary(info.id));
    return button;
}

function addPicture(media: HTMLElement, images: string[]): void {
    const [first, ...rest] = images;
    if (!first) return;
    const picture = make("img", "ohc-picture");
    picture.alt = "";
    picture.addEventListener("error", () => {
        const next = rest.shift();
        if (next) picture.src = next;
        else picture.remove();
    });
    picture.src = first;
    media.appendChild(picture);
}

function addTrailer(media: HTMLElement, info: CardInfo): Trailer {
    const video = make("div", "ohc-video");
    const progress = make("div", "ohc-progress");
    const bar = progress.appendChild(make("div", "ohc-bar"));
    let muted = isTrailerMuted();

    const renderSound = () => {
        const label = muted ? "Turn sound on" : "Mute";
        sound.innerHTML = muted ? ICONS.muted : ICONS.sound;
        sound.title = label;
        sound.setAttribute("aria-label", label);
    };
    const sound = iconButton("ohc-sound", "", "", () => {
        muted = !muted;
        // stays that way for the next trailers, same switch as in the settings
        setTrailerMuted(muted);
        trailer.setSound(muted, getTrailerVolume());
        renderSound();
    });
    renderSound();

    media.append(video, progress, sound);
    const trailer = playTrailer(video, {
        ids: info.trailers,
        muted,
        volume: getTrailerVolume(),
        onPlaying: () => media.classList.add("ohc-playing"),
        onProgress: (fraction) => { bar.style.transform = `scaleX(${fraction})`; },
        onStopped: () => media.classList.remove("ohc-playing"),
    });
    return trailer;
}

function openCard(poster: HTMLElement, info: CardInfo): void {
    closeCard();
    if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = CARD_STYLES;
        document.head.appendChild(style);
    }

    const picture = poster.querySelector('[class*="poster-container-"]') ?? poster;
    const box = picture.getBoundingClientRect();
    const element = make("div", "");
    element.id = CARD_ID;
    element.setAttribute("role", "group");
    element.setAttribute("aria-label", info.name);
    element.style.width = `${cardWidth(box.width, innerWidth)}px`;

    const media = element.appendChild(make("div", "ohc-media"));
    media.addEventListener("click", () => go(detailHash(info)));
    addPicture(media, info.images);

    const body = element.appendChild(make("div", "ohc-body"));
    // the page behind Play is also Stremio's details page, so this opens up the card itself
    const more = make("div", "ohc-more");
    for (const [label, value] of [["IMDb", info.rating], ["Cast", info.cast.join(", ")], ["Director", info.directors.join(", ")]]) {
        if (!value) continue;
        const line = more.appendChild(make("div", ""));
        line.append(make("b", "", label), value);
    }
    body.appendChild(make("div", "ohc-title", info.name));
    const facts = [info.year, info.runtime, info.genres.join(", ")].filter(Boolean);
    if (facts.length) body.appendChild(make("div", "ohc-facts")).append(...facts.map(fact => make("span", "", fact)));
    if (info.description) body.appendChild(make("div", "ohc-description", info.description));

    body.appendChild(more);

    const moreButton = iconButton("ohc-round", ICONS.info, "More info", () => {
        moreButton.setAttribute("aria-expanded", String(element.classList.toggle("ohc-expanded")));
        place();
    });
    moreButton.setAttribute("aria-expanded", "false");
    const buttons = body.appendChild(make("div", "ohc-buttons"));
    const play = iconButton("ohc-play", ICONS.play, info.resume ? "Continue watching" : "Choose a stream", () => go(info.resume ?? detailHash(info)));
    play.append("Play");
    play.setAttribute("aria-label", "Play");
    buttons.append(play, libraryButton(info), moreButton);

    element.addEventListener("mouseleave", closeCard);
    document.body.appendChild(element);
    const place = () => {
        const { left, top } = placeCard(box, { width: element.offsetWidth, height: element.offsetHeight }, { width: innerWidth, height: innerHeight }, mouse);
        element.style.left = `${left}px`;
        element.style.top = `${top}px`;
    };
    place();
    card = { element, trailer: null };
    if (isHoverTrailersEnabled() && info.trailers.length) card.trailer = addTrailer(media, info);
}

async function show(current: Hover, loading: Promise<CardInfo | null>): Promise<void> {
    const info = await loading;
    // moved on, or Stremio redrew the page
    if (hover !== current) return;
    stopHover();
    if (!info || !current.poster.isConnected || !isHoverCardsEnabled() || !document.hasFocus()) return;
    skipped = current.poster;
    openCard(current.poster, info);
}

function onMouseOver(e: MouseEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest(`#${CARD_ID}`)) return;
    const poster = target?.closest<HTMLElement>(POSTER) ?? null;
    if (hover?.poster === poster) return;
    stopHover();
    if (poster !== skipped) skipped = null;
    if (!poster || poster === skipped || e.buttons || !isHoverCardsEnabled()) return;
    const link = parsePosterLink(poster.getAttribute("href"));
    if (!link) return;

    const delay = getHoverDelay() * 1000;
    const current: Hover = {
        poster,
        link,
        // looked up halfway, so the card is complete when it opens and passing by costs nothing
        timer: setTimeout(() => {
            const loading = loadTitle(link).catch((err) => {
                logger.warn(`Could not load ${link.id}: ${err}`);
                return null;
            });
            current.timer = setTimeout(() => void show(current, loading), delay / 2);
        }, delay / 2),
    };
    hover = current;
}

// clicking or scrolling means they're busy with something else
function onBusy(e: Event): void {
    if (e.target instanceof Element && e.target.closest(`#${CARD_ID}`) && e.type !== "wheel") return;
    if (hover) skipped = hover.poster;
    closeAll();
}

export function applyHoverCardSettings(): void {
    if (!isHoverCardsEnabled()) closeAll();
}

let started = false;

export function setupHoverCards(): void {
    if (started) return;
    started = true;
    document.addEventListener("mousemove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; }, { capture: true, passive: true });
    document.addEventListener("mouseover", onMouseOver, { capture: true, passive: true });
    document.addEventListener("mouseleave", closeAll);
    for (const type of ["mousedown", "wheel", "keydown"]) document.addEventListener(type, onBusy, { capture: true, passive: true });
    window.addEventListener("hashchange", closeAll);
    window.addEventListener("resize", closeAll);
    window.addEventListener("blur", closeAll);
    document.addEventListener("visibilitychange", closeAll);
}
