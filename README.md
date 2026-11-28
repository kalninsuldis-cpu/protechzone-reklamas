# ProTechZone reklāmas

Automātiskas sociālo tīklu reklāmas veikalam [protechzone.lv](https://protechzone.lv).

- `products.json`: preces, kuras reklamē pēc kārtas (viena dienā). Lai pievienotu preci, iekopē jaunu ierakstu ar tādiem pašiem laukiem.
- `template.html`: reklāmas dizains (1080×1350, Instagram un Facebook 4:5).
- `render.mjs`: uzzīmē dienas reklāmu `ads/GGGG-MM-DD.jpg` un ieraksta `latest.json`.
- `.github/workflows/daily-ad.yml`: katru rītu automātiski palaiž zīmēšanu.

Claude katru rītu paņem `latest.json` un ieplāno ierakstu Buffer (Facebook, Instagram, TikTok).
