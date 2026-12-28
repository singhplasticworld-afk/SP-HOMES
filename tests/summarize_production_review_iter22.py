"""Summarize actual independent production review artifacts without touching app data."""
import json
from pathlib import Path

root = Path('/app/test_reports')
for filename, key in [('production_review_browser_iter22.json','checks'),('production_review_api_iter22.json','results'),('dispatch_planning_browser_iter22.json','checks'),('dispatch_planning_api_iter22.json','results')]:
    data = json.loads((root/filename).read_text())
    values = data[key]
    print(filename, sum(values.values()), '/', len(values))
    if filename.startswith('production_review_browser'):
        for layout in data['layouts']:
            if layout.get('overflow'):
                print(json.dumps(layout, indent=2))