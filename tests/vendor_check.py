"""Compare the three documented text samples independently, using exclusive ends."""
import collections
import json
import sys
import xml.etree.ElementTree as ET
import zipfile


def normalize(s):
    return s.replace("\r\n", "\n").replace("\r", "\n")


def units(s):
    return len(normalize(s).encode("utf-16-le")) // 2


def guid(node, field="guid"):
    return node.get(field).lower()


def target(node):
    return guid(node, "targetGUID")


project = json.load(sys.stdin)
archive = zipfile.ZipFile(sys.argv[1])
paths = {path.lower(): path for path in archive.namelist()}
root = ET.fromstring(archive.read(paths["project.qde"]))
codes = root.findall(".//{*}Code")
index = {guid(node): k for k, node in enumerate(codes)}
parents = {child: k for k, node in enumerate(codes) for child in node.findall("{*}Code")}
assert len(codes) == len(project["codes"])
used = set()
renamed = definitions = 0
for k, node in enumerate(codes):
    detail = project["details"][k]
    assert detail["parent"] == parents.get(node), "Parent mismatch"
    base = node.get("name").strip()
    name = base
    ordinal = 1
    while name in used:
        ordinal += 1
        name = f"{base} ({ordinal})"
    renamed += name != base
    used.add(name)
    assert project["codes"][k] == name, "Code name mismatch"
    assert detail["definition"] == node.findtext("{*}Description", ""), "Definition mismatch"
    definitions += bool(detail["definition"])

docs = {doc["id"]: doc for doc in project["docs"]}
sources = root.findall("./{*}Sources/{*}TextSource")
assert len(sources) == len(docs) == len(project["docs"])
variables = {guid(v): v.get("name") for v in root.findall("./{*}Variables/{*}Variable")}
groups = collections.defaultdict(set)
for group in root.findall("./{*}Sets/{*}Set"):
    for member in group.findall("{*}MemberSource"):
        groups[target(member)].add(group.get("name"))
missing = extra = assignments = text_errors = selections = attributes = 0

for source in sources:
    doc = docs[guid(source)]
    assert doc["name"] == source.get("name").strip(), "Document name mismatch"
    key = "sources/" + source.get("plainTextPath")[11:].lower()
    raw = archive.read(paths[key]).decode("utf-8-sig")
    text_errors += doc["text"] != normalize(raw)
    expected = collections.Counter()
    for sel in source.findall("{*}PlainTextSelection"):
        selections += 1
        a, b = int(sel.get("startPosition")), int(sel.get("endPosition"))
        assert 0 <= a < b <= len(raw)
        for ref in sel.findall("{*}Coding/{*}CodeRef"):
            expected[units(raw[:a]), units(raw[:b]), index[target(ref)]] += 1
            assignments += 1
    actual = collections.Counter(
        (m["start"], m["end"], m["code"]) for m in doc["marks"] if "code" in m
    )
    missing += sum((expected - actual).values())
    extra += sum((actual - expected).values())
    values = {variables[target(v[0])]: v[1].text or "" for v in source.findall("{*}VariableValue")}
    assert values == {a["name"]: a["value"] for a in doc.get("attributes", [])}, "Attribute mismatch"
    attributes += len(values)
    assert groups[guid(source)] == set(filter(None, doc.get("group", "").split(", "))), "Set mismatch"

# These public samples contain no nonempty passage annotations or memos.
assert not root.findall("./{*}Notes/{*}Note")
assert not any(item.text for item in root.findall(".//{*}PlainTextSelection/{*}Description"))
assert not project.get("memos")
assert not any("memo" in m for doc in docs.values() for m in doc["marks"])
print(json.dumps(dict(origin=root.get("origin"), documents=len(docs), codes=len(codes),
                      selections=selections, assignments=assignments, missing=missing, extra=extra,
                      renamed=renamed, definitions=definitions, attributes=attributes,
                      memberships=sum(map(len, groups.values())), textErrors=text_errors)))
