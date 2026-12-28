# Private photos

Private photos appear on the photos page only for people with a key. They are encrypted on your computer, and GitHub only ever gets the encrypted files.

## Once

Install the [GitHub CLI](https://cli.github.com), [Git LFS](https://git-lfs.com), ImageMagick 7 and `jq`, and sign in with `gh auth login`. On Arch Linux: `sudo pacman -S github-cli git-lfs imagemagick jq`. `git push` has to work in this repository, because the originals are uploaded with it.

## Photos

Put them into folders by year and place, in `private-photos` in your home folder. Then run `./private-photos/manage.sh publish`.

```
~/private-photos/photos/2026/Oslo, Norway/DSC01234.JPG
```

To take a photo offline, delete it there and publish again.

Your file is published too, encrypted and unchanged, behind the link "Original" in the viewer. People with a key also get what the camera or phone wrote into it, which can be the exact place. The smaller versions have none of that.

The website itself has only the smaller versions, about 0.8 MB per photo. Together they can have 800 MB, because GitHub Pages allows 1 GB for the whole website, so there is room for about 1,000 photos.

The originals are in [Git LFS](https://docs.github.com/en/billing/concepts/product-billing/git-lfs) like the public ones, in the branch `private-originals`. They share its free 10 GiB, and each view counts against 10 GiB of downloads a month. Each original is uploaded only once, because GitHub never deletes anything from there: a deleted or changed photo keeps taking up its space. `remove` does not touch the originals, so it also works when there is no space left. Photos that are new at that moment get their original with the next `publish`.

## People

```sh
./private-photos/manage.sh add "Anna"      # prints a key for Anna
./private-photos/manage.sh remove "Anna"   # everyone else keeps their access
./private-photos/manage.sh list
```

- Each command waits until the website shows the change. Someone is removed only when it says "Done".
- Give everyone a key of their own, so you can remove one person later. Send it in an encrypted messenger such as Signal.
- They paste it on the photos page behind the padlock. The browser remembers it until they remove it there.
- Whoever has the key has the access. If one gets into the wrong hands, remove the person and add them again.
- Use only one computer for this, and keep a copy of `~/private-photos` in a safe place. It has all keys: without `people.json`, everyone needs a new one, and without `originals.json`, all originals are uploaded again.

## What it protects against

- Anyone can download the encrypted files, but not open them. They see how many photos and people there are and the rough size of each photo, but no names, places or years.
- Each photo has a random secret of its own. It is encrypted with AES-256 and then signed with HMAC-SHA-512, so nobody can change it unnoticed. The list of photos has the secrets of the photos, and its own secret is encrypted for each person with their key (HKDF with SHA-512). A key has 512 random bits, so nobody can guess one.
- `manage.sh` leaves the encryption to OpenSSL and never passes it a key as an option, because other users of the computer could see that.
- Quantum computers do not help to open the files: they threaten public-key methods such as RSA and elliptic curves, and there is none here. AES-256 and SHA-512 are among the methods that the NSA approves against them (CNSA 2.0).
- Everything on the website gets new keys and file names each time you publish, and the old files are deleted from GitHub. So a removed person can open neither the new photos nor the old ones on the website.
- An original keeps its secret, which only the current list of photos and your computer have. When you delete a photo, its secret is deleted from both, and nobody can open the encrypted original that stays at GitHub.

## What it cannot prevent

- A person with access can save photos or pass on their key.
- Someone who saved the encrypted files earlier can still open those with a key that was valid then. For the originals, the encrypted list of photos from then is enough, because they stay at GitHub.
- Whoever can change this repository or the website can change the scripts that open the photos. Protect your GitHub account with a passkey or two-factor authentication.
