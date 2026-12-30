/**
 * The release this build shows in its footer.
 *
 * Server-only: it asks git for the newest `v*` tag, so publishing a release is all it takes
 * to change the number (`release-site.yml` rebuilds the site when that happens). Without git
 * history, as in a zip download, the version in `package.json` is the fallback.
 */

import { execFileSync } from "node:child_process";
import pkg from "../../package.json" with { type: "json" };

/** `v1.0.0-beta.2`; anything else a tag command might print is not a release. */
const RELEASE = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/;

/** Pick the version to show from what git printed, if it printed a release at all. */
export function releaseFrom(tag: string | undefined, packageVersion: string): string {
  const name = tag?.trim() ?? "";
  return RELEASE.test(name) ? name : `v${packageVersion}`;
}

function newestTag(): string | undefined {
  try {
    return execFileSync("git", ["describe", "--tags", "--abbrev=0", "--match", "v*"], {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return undefined;
  }
}

export const RELEASE_VERSION = releaseFrom(newestTag(), pkg.version);
