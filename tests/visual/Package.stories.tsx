import { useState } from "react";
import { __entry as a2ui } from "../../src/a2ui";
import { __entry as catalog } from "../../src/a2ui/catalog-basic";
import { __entry as ui } from "../../src/ui";
import "./package.css";

const entries = { Core: "omnichatkit/core", A2UI: a2ui, UI: ui, Catalog: catalog };

function PackageProbe() {
  const [path, setPath] = useState<string>(entries.Core);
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
