"""Inky in other apps on Windows, with real keys and a real mouse: a highlight and
a snip in Notepad, explained by a stand-in for Qwen 4.
    python Tests/windows.py <Sketchling.exe> <folder for the pictures>
It takes over the screen and the clipboard for about a minute."""
import ctypes, json, os, subprocess, sys, tempfile, time
from ctypes import wintypes
HERE = os.path.dirname(os.path.abspath(__file__))
LINE = 'Signing out deletes the record on the server.'
user, kernel, dwm = ctypes.WinDLL('user32'), ctypes.WinDLL('kernel32'), ctypes.WinDLL('dwmapi')
sys.stdout.reconfigure(encoding='utf-8')
user.SetProcessDpiAwarenessContext.argtypes = [ctypes.c_void_p]
for name in ('GetForegroundWindow', 'GetClipboardData'): getattr(user, name).restype = ctypes.c_void_p
for name in ('GlobalAlloc', 'GlobalLock'): getattr(kernel, name).restype = ctypes.c_void_p
for call in (kernel.GlobalLock, kernel.GlobalUnlock): call.argtypes = [ctypes.c_void_p]
kernel.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
user.SetClipboardData.argtypes = [wintypes.UINT, ctypes.c_void_p]
KEYS = {'ctrl': 0x11, 'alt': 0x12, 'win': 0x5b, 'shift': 0x10, 'enter': 0x0d, 'esc': 0x1b, 'home': 0x24, 'end': 0x23, 'down': 0x28}
EXTRA = ('win', 'home', 'end', 'down')

def key(name, up=False):
    code = KEYS.get(name) or ord(name.upper())
    user.keybd_event(code, user.MapVirtualKeyW(code, 0), (1 if name in EXTRA else 0) | (2 if up else 0), 0); time.sleep(.03)
def press(names):
    names = names.split('+')
    for name in names: key(name)
    for name in reversed(names): key(name, True)
    time.sleep(.1)
def write(text):
    for letter in text:
        code = user.VkKeyScanW(ord(letter)); shift = code & 0x100
        if shift: key('shift')
        for flag in (0, 2): user.keybd_event(code & 0xff, user.MapVirtualKeyW(code & 0xff, 0), flag, 0)
        if shift: key('shift', True)
        time.sleep(.02)
def move(x, y): user.SetCursorPos(int(x), int(y)); time.sleep(.03)
def button(up): user.mouse_event(4 if up else 2, 0, 0, 0, 0); time.sleep(.08)
def drag(a, b):
    move(*a); button(False)
    for i in range(1, 11): move(a[0] + (b[0] - a[0]) * i / 10, a[1] + (b[1] - a[1]) * i / 10)
    time.sleep(.1); button(True)
def click(x, y): move(x, y); button(False); button(True)

def windows(title):
    """The visible windows with this title, and where they are."""
    found = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def look(window, _):
        text = ctypes.create_unicode_buffer(300); user.GetWindowTextW(window, text, 300)
        if user.IsWindowVisible(window) and (text.value == title or title.startswith('*') and text.value.endswith(title[1:])):
            r = wintypes.RECT()
            # Without the invisible edge that Windows keeps around a window.
            if dwm.DwmGetWindowAttribute(wintypes.HWND(window), 9, ctypes.byref(r), ctypes.sizeof(r)): user.GetWindowRect(window, ctypes.byref(r))
            found.append((window, r.left, r.top, r.right - r.left, r.bottom - r.top))
        return True
    user.EnumWindows(look, 0)
    return found
def until(what, find, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        found = find()
        if found: return found
        time.sleep(.1)
    raise AssertionError('Timed out: ' + what)
def clipboard(text=None):
    for _ in range(40):
        if user.OpenClipboard(None): break
        time.sleep(.05)
    try:
        if text is None:
            held = user.GetClipboardData(13)
            if not held: return None
            words = ctypes.wstring_at(kernel.GlobalLock(held)); kernel.GlobalUnlock(held); return words
        user.EmptyClipboard(); data = (text + '\0').encode('utf-16-le'); held = kernel.GlobalAlloc(2, len(data))
        ctypes.memmove(kernel.GlobalLock(held), data, len(data)); kernel.GlobalUnlock(held); user.SetClipboardData(13, held)
    finally: user.CloseClipboard()
def picture(name):
    """What a person would see now."""
    size = [user.GetSystemMetrics(i) for i in (0, 1)]
    file = os.path.join(PICTURES, name + '.png').replace("'", "''")
    subprocess.run(['powershell', '-NoProfile', '-Command', f"Add-Type -AssemblyName System.Drawing; $b=New-Object Drawing.Bitmap {size[0]},{size[1]}; [Drawing.Graphics]::FromImage($b).CopyFromScreen(0,0,0,0,$b.Size); $b.Save('{file}')"], check=True)

def screen(width, height):
    """A screen of an ordinary size. The one of a GitHub computer is very small."""
    class Mode(ctypes.Structure):
        _fields_ = [('name', wintypes.WCHAR * 32), ('versions', wintypes.WORD * 2), ('size', wintypes.WORD), ('extra', wintypes.WORD), ('fields', wintypes.DWORD), ('place', ctypes.c_byte * 16),
                    ('shorts', ctypes.c_short * 5), ('form', wintypes.WCHAR * 32), ('pixels', wintypes.WORD), ('bits', wintypes.DWORD), ('width', wintypes.DWORD), ('height', wintypes.DWORD), ('rest', wintypes.DWORD * 10)]
    mode = Mode(); mode.size = ctypes.sizeof(Mode); user.EnumDisplaySettingsW(None, -1, ctypes.byref(mode))
    mode.width, mode.height, mode.fields = width, height, 0x80000 | 0x100000
    # Servers come without animations, and the lessons respect that.
    user.SystemParametersInfoW(0x1043, 0, ctypes.c_void_p(1), 3)
    print('screen change:', user.ChangeDisplaySettingsW(ctypes.byref(mode), 0), 'now', [user.GetSystemMetrics(i) for i in (0, 1)])

def check(name, ok, more=''):
    print(('ok    ' if ok else 'WRONG ') + name, more, flush=True)
    if not ok: check.wrong += 1
check.wrong = 0

def run(app, work):
    port, log, notes, home = (os.path.join(work, n) for n in ('port', 'log', 'notes.txt', 'home'))
    asked = lambda: [json.loads(l) for l in open(log, encoding='utf-8')] if os.path.exists(log) else []
    os.mkdir(home)
    with open(os.path.join(home, 'settings.json'), 'w') as f: json.dump({'lessonSettings': {'lang': 2, 'model': 'Qwen 4', 'depth': 1}}, f)
    with open(notes, 'w') as f: f.write('The browser keeps a cookie with only the session id.\n' + LINE + '\nA session also ends after 30 minutes without a click.\n')
    started = [subprocess.Popen([sys.executable, os.path.join(HERE, 'fixtures/qwen.py'), port, log])]
    try:
        until('the stand-in', lambda: os.path.exists(port) and os.path.getsize(port))
        output = open(os.path.join(PICTURES, 'app.log'), 'w')
        environment = {**os.environ, 'SKETCHLING_HOME': home, 'SKETCHLING_QWEN_URL': 'http://127.0.0.1:' + open(port).read() + '/v1/chat/completions'}
        started.append(subprocess.Popen([app, '--hidden'], env=environment, stdout=output, stderr=output))
        time.sleep(6)
        check('starts out of sight', started[1].poll() is None and not windows('Sketchling'))
        started.append(subprocess.Popen(['notepad', notes]))
        pad, x, y, _, _ = until('Notepad', lambda: windows('*Notepad'))[0]
        user.MoveWindow(ctypes.c_void_p(pad), 60, 60, 900, 420, True); time.sleep(.5)
        front = lambda: user.GetForegroundWindow() == pad
        click(400, 75); until('Notepad in front', front)
        clipboard('Keep me.')

        press('ctrl+home'); press('down'); press('shift+end'); picture('1-highlight')
        press('win+alt+e')
        panel = until('the panel', lambda: windows('Inky'))[0]
        until('the words', lambda: asked()); first = asked()[0]
        check('reads the highlight', first['highlight'] == LINE, first['highlight'])
        check('leaves the keyboard in Notepad', front())
        check('gives the clipboard back', clipboard() == 'Keep me.', clipboard())
        until('the drawing', lambda: windows('Inky')[0][4] > 400, 30); time.sleep(1.5); picture('2-panel')
        panel = windows('Inky')[0]; check('the panel fits its words and drawing', 300 < panel[3] < 700 and panel[4] > 400, panel[1:])
        drag((panel[1] + 200, panel[2] + 25), (panel[1] + 420, panel[2] + 65)); time.sleep(.5)
        # It follows once the mouse has clearly moved, so without the first step.
        moved = windows('Inky')[0]; check('the panel can be dragged', 180 < moved[1] - panel[1] < 230 and 25 < moved[2] - panel[2] < 45, moved[1:])

        before = len(asked()); press('win+alt+s')
        sheet = until('the sheet', lambda: windows('Sketchling'))[0]; time.sleep(1); picture('3-sheet')
        whole = [user.GetSystemMetrics(i) for i in (0, 1)]
        check('the sheet covers the screen', sheet[1] <= 0 and sheet[2] <= 0 and sheet[1] + sheet[3] >= whole[0] and sheet[2] + sheet[4] >= whole[1], sheet[1:]); check('the panel is out of the way', not windows('Inky'))
        drag((70, 112), (640, 190)); time.sleep(1); write('What does signing out delete?'); time.sleep(.3); picture('4-question')
        press('enter'); until('the snip', lambda: len(asked()) > before and windows('Inky')); snip = asked()[before]
        check('sends the question', snip['question'] == 'What does signing out delete?', snip['question'])
        check('sends a picture and the words in it', bool(snip['picture']) and LINE in ' '.join((snip['snip'] or '').split()), snip['snip'])
        until('the second drawing', lambda: windows('Inky')[0][4] > 520, 30); time.sleep(1.5); picture('5-snip')

        panel = windows('Inky')[0]; click(panel[1] + 170, panel[2] + 15)
        full = until('the full window', lambda: windows('Sketchling'))[0]; time.sleep(2); picture('6-window')
        check('a click opens the lesson as a window', full[3] >= 820 and not windows('Inky'), full[1:])
        press('win+alt+s'); until('the sheet again', lambda: len(windows('Sketchling')) == 2); time.sleep(.7); press('esc'); time.sleep(.7)
        check('Esc puts the sheet away', len(windows('Sketchling')) == 1)
        check('still runs', started[1].poll() is None)
    except AssertionError as problem: check(str(problem), False); picture('9-problem')
    finally:
        for process in reversed(started): subprocess.run(['taskkill', '/f', '/t', '/pid', str(process.pid)], capture_output=True)

user.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
if __name__ == '__main__':
    if sys.argv[1] == 'screen': screen(1920, 1080)
    else:
        PICTURES = os.path.abspath(sys.argv[2]); os.makedirs(PICTURES, exist_ok=True)
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as work: run(os.path.abspath(sys.argv[1]), work)
        sys.exit(1 if check.wrong else 0)
