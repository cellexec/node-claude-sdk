import { readFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";
export async function getUsage() {
    try {
        const raw = await readFile(join(homedir(), ".claude", "stats-cache.json"), "utf-8");
        return JSON.parse(raw);
    }
    catch {
        return null;
    }
}
