import json
import os
from pathlib import Path
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright

base = os.environ['KAEL_TEST_VIEWER_URL'].removesuffix('/viewer/')
capabilities = json.loads(os.environ['KAEL_TEST_CAPABILITIES'])
out = Path(os.environ['KAEL_TEST_OUTPUT_DIR'])
out.mkdir(parents=True, exist_ok=True)
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width': 1440, 'height': 1000}, device_scale_factor=1)
    context.add_init_script(f'window.KAEL_LOCAL_TEST_CAPABILITIES={json.dumps(capabilities)};')
    page = context.new_page()
    page.goto(base + '/viewer/', wait_until='networkidle')
    page.get_by_role('button', name='Connect to local test server').click()
    page.wait_for_function("document.querySelector('#connectionBadge').classList.contains('live')")
    assert 'demo-artifact' in page.locator('#envelope').inner_text()
    assert not page.locator('#patchButton').is_disabled()
    page.locator('#payloadDraft').fill('{"draft":"preserve through conflict and disconnect"}')

    current = page.evaluate('window.KaelViewer.state.envelope')
    body = json.dumps({'expectedEpoch': current['epoch'], 'expectedContentSha256': current['contentSha256'], 'patch': {'payload': {'externalWriter': True}}}).encode()
    request = Request(base + '/api/artifacts/demo-artifact', data=body, method='PATCH', headers={'Authorization': f"Bearer {capabilities['write']}", 'Content-Type': 'application/json'})
    with urlopen(request) as response:
        assert response.status == 200
    page.get_by_role('button', name='PATCH draft').click()
    page.wait_for_function("document.querySelector('#patchResult').textContent.includes('409 CONFLICT')")
    assert page.locator('#payloadDraft').input_value() == '{"draft":"preserve through conflict and disconnect"}'
    print('PASS browser: authenticated read; actual API stale-epoch HTTP 409; draft preserved')

    page.evaluate("fetch('/__test/drop-api',{method:'POST'})")
    page.get_by_role('button', name='Refresh reads').click()
    page.wait_for_function("document.querySelector('#connectionBadge').textContent.includes('STALE') && document.querySelector('#patchButton').disabled")
    assert 'STALE' in page.locator('#connectionBadge').inner_text()
    assert page.locator('#patchButton').is_disabled()
    assert 'WRITE DISABLED' in page.locator('#writeState').inner_text()
    assert page.locator('#payloadDraft').input_value() == '{"draft":"preserve through conflict and disconnect"}'
    page.screenshot(path=str(out / 'artifact-viewer-disconnected.png'), full_page=True)
    print('PASS browser: dropped backend shows STALE, disables writes, preserves draft')

    graph = context.new_page()
    graph.on('console', lambda message: print(f'3D console {message.type}: {message.text}'))
    graph.on('pageerror', lambda error: print(f'3D page error: {error}'))
    graph.goto(base + '/waterwheel-3d/', wait_until='networkidle')
    graph.get_by_role('button', name='Load local Waterwheel example').click()
    graph.wait_for_function("document.querySelector('#integrity').textContent.includes('HASH TREE OK') || document.querySelector('#integrity').textContent.includes('LOAD FAILED')", timeout=5000)
    print('3D load status:', graph.locator('#integrity').inner_text())
    assert 'HASH TREE OK' in graph.locator('#integrity').inner_text()
    assert graph.evaluate('window.Waterwheel3D.state.nodes.length') == 4
    output_id = graph.evaluate('window.Waterwheel3D.state.data.outputs[0].id')
    point = graph.evaluate('''(id) => { const p=window.Waterwheel3D.state.points.find(x=>x.id===id); const r=document.querySelector('#scene').getBoundingClientRect(); return {x:r.left+p.x,y:r.top+p.y}; }''', output_id)
    graph.mouse.click(point['x'], point['y'])
    graph.wait_for_function("document.querySelector('#nodeKind').textContent.includes('Stored model output')")
    assert 'replayable' in graph.locator('#payload').inner_text()
    assert 'LOCAL_FIXTURE_ONLY' in graph.locator('#boundary').inner_text()
    graph.screenshot(path=str(out / 'waterwheel-3d-receipt-observatory.png'), full_page=True)
    print('PASS browser: 3D Waterwheel graph loads 4 real local example nodes and inspects recorded output')
    browser.close()

print(f'Screenshots: {out / "artifact-viewer-disconnected.png"}; {out / "waterwheel-3d-receipt-observatory.png"}')
