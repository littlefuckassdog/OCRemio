// "Client Updates" page. Only says which version this is, the notice is in ui/updateNotice.ts.
import Updater from "../../../core/Updater";
import { CLASSES } from "../../../constants";

export function buildUpdatesCategoryContent(category: HTMLElement): void {
    const row = document.createElement("div");
    row.className = CLASSES.OPTION;
    row.innerHTML = `
        <div class="enhanced-option-heading">
            <div class="enhanced-option-label"></div>
            <div class="enhanced-option-description">When a new version is out, the home page shows a notice that opens the download page. OCRemio never installs updates by itself.</div>
        </div>
    `;
    row.querySelector(".enhanced-option-label")!.textContent = `OCRemio v${Updater.getCurrentVersion()}`;
    category.appendChild(row);
}
