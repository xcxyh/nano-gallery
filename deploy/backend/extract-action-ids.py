#!/usr/bin/env python3
"""Extract public action identifiers from the deployed production bundle."""
import json
from pathlib import Path
import re
import sys

bundle=Path(sys.argv[1]) if len(sys.argv)>1 else Path('/opt/nano-gallery/current/.next/server/app/[locale]/page.js')
pattern=r'"?([0-9a-f]{40})"?:\(\)=>Promise\.resolve\(\)\.then\(r\.bind\(r,\d+\)\)\.then\(e=>e\.(\w+)\)'
ids={name:identifier for identifier,name in re.findall(pattern,bundle.read_text())}
if not all(name in ids for name in ('loginAction','getSessionAction','saveTemplateAction','logoutAction')):
    raise SystemExit('Production bundle format changed; do not run app validation with incomplete action identifiers')
(Path(__file__).resolve().parent/'action-ids.json').write_text(json.dumps(ids))
print('Extracted',len(ids),'public action identifiers')
