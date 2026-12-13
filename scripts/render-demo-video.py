#!/usr/bin/env python3
"""Render a silent landing-page video from the real pnpm demo output."""

import subprocess
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'site/assets/receipt-demo.mp4'
POSTER = ROOT / 'site/assets/receipt-demo-poster.jpg'
WIDTH, HEIGHT, FPS, DURATION = 1280, 720, 20, 40

FONT_DIR = Path('/usr/share/fonts/truetype/dejavu')
MONO = str(FONT_DIR / 'DejaVuSansMono.ttf')
MONO_BOLD = str(FONT_DIR / 'DejaVuSansMono-Bold.ttf')
SANS = str(FONT_DIR / 'DejaVuSans.ttf')
SANS_BOLD = str(FONT_DIR / 'DejaVuSans-Bold.ttf')
SERIF = str(FONT_DIR / 'DejaVuSerif.ttf')


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def require_output(text: str, output: str) -> None:
    if text not in output:
        raise SystemExit(f'Expected demo output was missing; refusing to render a stale video: {text}')


def render_frame(time_seconds: float) -> Image.Image:
    background = '#F3F2EC'
    ink = '#20251F'
    muted = '#737970'
    green = '#B7D9A6'
    panel = '#171D1A'
    terminal_text = '#E5E9E1'
    dim = '#9AA69B'
    red = '#E7A47A'
    rule = '#4A554D'
    white = '#FFFFFF'

    image = Image.new('RGB', (WIDTH, HEIGHT), background)
    draw = ImageDraw.Draw(image)

    # Brand and title
    draw.rounded_rectangle((62, 49, 101, 88), radius=11, fill=ink)
    draw.text((73, 55), 'R', font=font(SERIF, 25), fill=white)
    draw.text((116, 57), 'receipt', font=font(SANS_BOLD, 21), fill=ink)
    draw.text((906, 63), 'END-TO-END WALKTHROUGH  ·  40 SEC', font=font(MONO_BOLD, 12), fill=muted)
    draw.text((64, 126), 'From repository guidance', font=font(SERIF, 43), fill=ink)
    draw.text((64, 178), 'to reviewable evidence.', font=font(SERIF, 43), fill='#71886B')
    draw.text((66, 236), 'Discover → extract → review → validate → check', font=font(SANS, 17), fill=muted)

    # Terminal window
    x0, y0, x1, y1 = 64, 276, 1216, 614
    draw.rounded_rectangle((x0, y0, x1, y1), radius=13, fill=panel)
    draw.rounded_rectangle((x0, y0, x1, y0 + 48), radius=13, fill='#232A25')
    draw.rectangle((x0, y0 + 30, x1, y0 + 48), fill='#232A25')
    for index, color in enumerate(('#E28C7B', '#E5C47B', '#92BD84')):
        draw.ellipse((x0 + 24 + index * 20, y0 + 17, x0 + 34 + index * 20, y0 + 27), fill=color)
    draw.text((x0 + 92, y0 + 15), 'receipt-demo  /  temporary repository', font=font(MONO, 13), fill='#B7C0B6')

    if time_seconds >= 3:
        draw.text((x0 + 35, y0 + 70), '$', font=font(MONO_BOLD, 17), fill=green)
        draw.text((x0 + 62, y0 + 70), 'pnpm demo', font=font(MONO_BOLD, 17), fill=terminal_text)

    onboarding = [
        ('1. Initialize Receipt in the temporary example repository.', terminal_text),
        ('Receipt is initialized. Review instruction sources with "receipt discover".', dim),
        ('2. Discover the repository guidance.', terminal_text),
        ('Found 1 instruction file(s): AGENTS.md', dim),
        ('3. Extract reviewable rule candidates.', terminal_text),
        ('Wrote 2 draft candidate(s). Review each before it can run.', dim),
        ('4. Demo-only review: apply pre-reviewed example rules.', '#D3C9A6'),
        ('Configuration is valid. 2 approved rule(s); gate mode: warn.', green),
    ]
    results = [
        ('5. Create a clean baseline; introduce one deliberate violation.', terminal_text),
        ('6. Check the change and write the receipt.', terminal_text),
        ('FAIL no-todo-in-source: Matched 1 added line(s).', red),
        ('  src/greeter.ts:5 // TODO: remove this deliberately introduced violation', terminal_text),
        ('FAIL source-change-needs-test: Source files changed without a matching test file change.', red),
        ('  src/greeter.ts Changed source file.', terminal_text),
        ('Receipt: 2 rule(s), 2 failure(s), 0 cannot verify.', green),
        ('JSON: receipt.json; SARIF: receipt.sarif', green),
    ]

    if 3 <= time_seconds < 25:
        visible_count = max(0, min(len(onboarding), int((time_seconds - 3) / 2.7) + 1))
        lines = onboarding[:visible_count]
    elif time_seconds >= 25:
        visible_count = max(0, min(len(results), int((time_seconds - 25) / 1.7) + 1))
        lines = results[:visible_count]
    else:
        lines = []

    line_y = y0 + 116
    line_gap = 29
    for index, (text, color) in enumerate(lines):
        draw.text((x0 + 35, line_y + index * line_gap), text, font=font(MONO, 13), fill=color)

    if time_seconds < 10:
        phase = '1 / 3  ·  DISCOVER INSTRUCTIONS'
        caption = 'Receipt finds AGENTS.md in the disposable repository.'
    elif time_seconds < 17:
        phase = '2 / 3  ·  DRAFT CANDIDATES'
        caption = 'Two suggestions are created. Both still need review.'
    elif time_seconds < 25:
        phase = '2 / 3  ·  REVIEW BEFORE ENFORCEMENT'
        caption = 'The demo uses a pre-reviewed fixture; real teams edit rules by hand.'
    elif time_seconds < 37:
        phase = '3 / 3  ·  CHECK WITH EVIDENCE'
        caption = 'Two findings include file evidence; output remains local.'
    else:
        phase = 'SCOPE'
        caption = 'Example walkthrough only. It makes no accuracy claim.'

    draw.text((65, 643), phase, font=font(MONO_BOLD, 11), fill='#577253')
    draw.text((340, 640), caption, font=font(SANS, 13), fill=muted)
    draw.text((1110, 643), f'{min(DURATION, int(time_seconds) + 1):02d} / {DURATION}', font=font(MONO, 11), fill=muted)
    draw.rounded_rectangle((64, 685, 1216, 689), radius=2, fill='#DBDDD4')
    progress = int(1152 * min(time_seconds / DURATION, 1))
    draw.rounded_rectangle((64, 685, 64 + progress, 689), radius=2, fill='#86A47D')
    return image


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(['pnpm', 'demo'], cwd=ROOT, text=True, capture_output=True, check=True)
    output = result.stdout + result.stderr
    expected = [
        '1. Initialize Receipt in the temporary example repository.',
        '2. Discover the repository guidance.',
        '3. Extract reviewable rule candidates.',
        'Wrote 2 draft candidate(s) to rules.candidates.yaml.',
        '4. Demo-only review step: apply the pre-reviewed example rules.',
        '5. Create a clean Git baseline, then introduce one deliberate violation.',
        '6. Check the change and write the receipt.',
        'FAIL no-todo-in-source: Matched 1 added line(s).',
        'FAIL source-change-needs-test: Source files changed without a matching test file change.',
        'Receipt: 2 rule(s), 2 failure(s), 0 cannot verify.',
    ]
    for line in expected:
        require_output(line, output)

    poster = render_frame(DURATION - 1)
    poster.save(POSTER, quality=88, optimize=True)

    command = [
        imageio_ffmpeg.get_ffmpeg_exe(),
        '-y',
        '-loglevel',
        'error',
        '-f',
        'rawvideo',
        '-vcodec',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        '-s',
        f'{WIDTH}x{HEIGHT}',
        '-r',
        str(FPS),
        '-i',
        '-',
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '25',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        str(OUT),
    ]
    process = subprocess.Popen(command, stdin=subprocess.PIPE)
    try:
        assert process.stdin is not None
        for index in range(FPS * DURATION):
            process.stdin.write(render_frame(index / FPS).tobytes())
        process.stdin.close()
        code = process.wait()
        if code:
            raise SystemExit(f'ffmpeg exited with status {code}')
    except BaseException:
        process.kill()
        raise

    print(f'Recorded {OUT} ({OUT.stat().st_size} bytes)')
    print(f'Poster {POSTER} ({POSTER.stat().st_size} bytes)')


if __name__ == '__main__':
    main()
