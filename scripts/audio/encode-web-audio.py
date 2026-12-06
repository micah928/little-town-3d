import json, os, subprocess, sys, time
import imageio_ffmpeg

MANIFEST = 'public/audio/audio-manifest.json'
OUT = '.tmp/audio-light'
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

music = json.load(open(MANIFEST, encoding='utf-8'))['assets']
total = 0
started = time.time()
for asset in music:
    kind = asset['type']
    src = os.path.join('public/audio', asset['path'])
    dst = os.path.join(OUT, asset['path'])
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if kind == 'music':
        codec = ['-b:a', '96k', '-ac', '2']
    else:
        codec = ['-b:a', '64k', '-ac', '1']
    cmd = [FFMPEG, '-y', '-hide_banner', '-loglevel', 'error', '-i', src,
           '-map_metadata', '-1', '-vn', '-codec:a', 'libmp3lame', *codec,
           '-ar', '44100', dst]
    subprocess.run(cmd, check=True)
    size = os.path.getsize(dst)
    total += size
    print(f'{kind:8} {asset["path"]:52} {os.path.getsize(src)/1e6:5.2f} -> {size/1e6:5.2f} MB')
print('TOTAL', round(total/1e6, 2), 'MB in', round(time.time()-started, 1), 's')