# thilohohlt.com

My personal website, built using the [Zola static site engine](https://www.getzola.org)

## Develop

Needs [Zola](https://www.getzola.org/documentation/getting-started/installation/) 0.23.6 (the version the workflows use) and [Git LFS](https://git-lfs.com) for the photos.

```sh
git lfs install
git lfs pull --include="static/photography/optimized/*"  # the WebP photos are enough to build
zola serve                                              # http://127.0.0.1:1111, with live reload
./check.sh                                              # the CI checks, without Lighthouse (needs Node.js)
```

See [CLAUDE.md](CLAUDE.md) for how the site is put together.

## Deploy

Every push to `main` is checked, built and published by `.github/workflows/site.yml`. In the repository settings, **Settings → Pages → Build and deployment → Source** must be **GitHub Actions**, and the custom domain is set there too.
