import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const DATA_DIR = fileURLToPath(new URL("../../data/", import.meta.url));
export const SEALED_FILE = "server/data/sealed_predictions.json"; // repo-relative
export const SEAL_MD = "SEAL.md";
export const ACCURACY_FILE = "server/data/accuracy.json";
