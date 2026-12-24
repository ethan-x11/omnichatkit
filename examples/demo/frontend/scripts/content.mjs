import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { A2UIMessageProcessor } from "omnichatkit/a2ui";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
mkdirSync("generated", { recursive: true });
const read = path => readFileSync(path, "utf8").replaceAll("\r", "");
const save = (name, data) => writeFileSync(`generated/${name}.json`, JSON.stringify(data));
const gallery = "../backend/app/agents/examples";
const examples = readdirSync(gallery).filter(f => f.endsWith(".json")).sort().map(file => {
  const item = JSON.parse(read(`${gallery}/${file}`));
  const processor = new A2UIMessageProcessor();
  for (const message of item.messages) {
    if (!processor.process(message)) throw new Error(`Invalid A2UI envelope in ${file}`);
  }
  return { slug: file.slice(0, -5), ...item };
});
save("examples", examples);
for (const name of ["dashboard","analytics"]) save(name,JSON.parse(read("../backend/app/agents/a2ui/"+name+".json")));
save("catalog",Object.keys(JSON.parse(read("../../../src/a2ui/schemas/v1_0/basic_catalog.json")).components));

const dir = "../../../docs/guides";
const guides = readdirSync(dir).filter(f => f.endsWith(".md")).sort().map(file => ({
  slug: file.slice(0,-3), body: read(dir+"/"+file)
}));
guides.unshift({slug:"demo-setup",body:read("../README.md")});
save("guides", guides.map(({slug,body}) => ({slug, title: body.split("\n")[0].slice(2),body})));

const root = "node_modules/omnichatkit";
const manifest = JSON.parse(read(root+"/package.json"));
const files = Object.entries(manifest.exports).map(([key, value]) => ({
  name: key.replace(/^\./, manifest.name),
  path: root+"/"+(value.types.import ?? value.types).slice(2)
}));
const program = ts.createProgram(files.map(f => f.path), {
  module: ts.ModuleKind.NodeNext, skipLibCheck: true, types: []
});
const checker = program.getTypeChecker();
const entries = files.map(({name,path}) => {
  if (name.endsWith(".css")) return {name, symbols:[]};
  const file = program.getSourceFile(path);
  const symbols = checker.getExportsOfModule(checker.getSymbolAtLocation(file))
    .filter(s => !s.name.startsWith("__"))
    .map(s => {
      const symbol = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
      const signature = symbol.declarations?.map(d => d.getText()).join("\n") ?? "";
      const summary = ts.displayPartsToString(symbol.getDocumentationComment(checker));
      return { name:s.name, signature, summary, typeOnly: !(symbol.flags & ts.SymbolFlags.Value) };
    }).sort((a,b)=>a.name.localeCompare(b.name));
  return {name,symbols};
});
save("entries",entries);
console.log(`${manifest.name}@${manifest.version} · ${entries.length} modules · ${examples.length} surfaces · ${guides.length} guides`);
