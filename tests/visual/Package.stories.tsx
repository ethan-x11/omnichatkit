import { useState } from "react";
import { SurfaceDataModel } from "../../src/a2ui";
import { basicCatalog } from "../../src/a2ui/catalog-basic";
import { createOmniChatStore } from "../../src/core";
import { Button } from "../../src/ui";
import "./package.css";

/** Shows a path only when one of its real exports loaded. */
function loaded(path: string, value: unknown) {
  if (!value) throw new Error(`${path} did not load`);
  return path;
}

const entries = {
  Core: loaded("omnichatkit/core", createOmniChatStore),
  A2UI: loaded("omnichatkit/a2ui", SurfaceDataModel),
  UI: loaded("omnichatkit/ui", Button),
  Catalog: loaded("omnichatkit/a2ui/catalog-basic", basicCatalog),
};

function PackageProbe() {
  const [path, setPath] = useState(entries.Core);
  return (
    <section className="package-probe">
      <h1>OmniChatKit</h1>
      <fieldset>
        <legend>Package entry</legend>
        {Object.entries(entries).map(([label, entry]) => (
          <label key={entry}>
            <input
              type="radio"
              name="entry"
              checked={path === entry}
              onChange={() => { setPath(entry); }}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <output aria-label="Import path">{path}</output>
    </section>
  );
}

export default {
  title: "Foundations/Package",
  component: PackageProbe,
  parameters: { layout: "centered" },
};

export const Smoke = { render: PackageProbe };
