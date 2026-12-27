import { STORAGE_KEYS } from "../../../constants";
import { readFlag, writeFlag } from "../../../utils/flags";
export const isRemoveFinishedEnabled = () => readFlag(STORAGE_KEYS.REMOVE_FINISHED, true);
export function setRemoveFinishedEnabled(on: boolean): void { writeFlag(STORAGE_KEYS.REMOVE_FINISHED, on); }
export function setupRemoveFinished(): void {}
