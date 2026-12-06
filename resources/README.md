# Capacitor Resources

This folder holds the source artwork for native Android icons & splash screens.

## Files

- `icon.png`  — source app icon (≥ 1024×1024 recommended; current file is the user-supplied 245×206 PNG, which Capacitor will scale).

## Regenerating native Android icons

After running `npx cap add android` once, install the official assets generator
and let it build every required mipmap density:

```bash
npm install -D @capacitor/assets
npx cap assets generate android
```

That command reads `resources/icon.png` and writes the full set of
`android/app/src/main/res/mipmap-*/ic_launcher*` files automatically.

If you want to also generate a splash screen, drop a `splash.png`
(2732×2732 recommended) into this folder and re-run the same command.

## Manual fallback

If you can't use `@capacitor/assets`, you can manually replace
`android/app/src/main/res/mipmap-*/ic_launcher.png` and
`ic_launcher_round.png` with size-correct copies of `icon.png`:

| density-folder | size    |
|----------------|---------|
| mipmap-mdpi    | 48×48   |
| mipmap-hdpi    | 72×72   |
| mipmap-xhdpi   | 96×96   |
| mipmap-xxhdpi  | 144×144 |
| mipmap-xxxhdpi | 192×192 |
