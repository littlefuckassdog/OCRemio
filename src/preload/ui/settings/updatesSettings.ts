// "Client Updates" page. Only says which version this is, see core/Updater.ts for why.
import Updater from "../../../core/Updater";
import { CLASSES } from "../../../constants";

export function buildUpdatesCategoryContent(category: HTMLElement): void {
    const row = document.createElement("div");
    row.className = CLASSES.OPTION;
    row.innerHTML = `
        <div class="enhanced-option-heading">
            <div class="enhanced-option-label"></div>
            <div class="enhanced-option-description">This is your own build, so it never checks for updates or replaces itself. To bring in a newer version of the original app, follow UPDATING.md in the project folder.</div>
        </div>
    `;
    row.querySelector(".enhanced-option-label")!.textContent = `Stremio Reimagined v${Updater.getCurrentVersion()}`;
    category.appendChild(row);
}
