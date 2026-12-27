# Private photos

Private photos appear on the photography page only for people with a key. They are encrypted on your computer, and GitHub only ever gets the encrypted files.

## Once

Install the [GitHub CLI](https://cli.github.com), ImageMagick 7 and `jq`, and sign in with `gh auth login`. On Arch Linux: `sudo pacman -S github-cli imagemagick jq`.

## Photos

Put them into folders by year and place, in `private-photos` in your home folder. Then run `./private-photos/manage.sh publish`.

```
~/private-photos/photos/2026/Oslo, Norway/DSC01234.JPG
```

To take a photo offline, delete it there and publish again.

Your file is published too, encrypted and unchanged, behind the link "Original" in the viewer. People with a key also get what the camera or phone wrote into it, which can be the exact place. The smaller versions have none of that.

Together, the encrypted files can have 800 MB, because GitHub Pages allows 1 GB for the whole website. With originals of 9 MB, that is enough for about 80 photos.

## People

```sh
./private-photos/manage.sh add "Anna"      # prints a key for Anna
./private-photos/manage.sh remove "Anna"   # everyone else keeps their access
./private-photos/manage.sh list
```

- Each command waits until the website shows the change. Someone is removed only when it says "Done".
- Give everyone a key of their own, so you can remove one person later. Send it in an encrypted messenger such as Signal.
- They paste it on the photography page behind the padlock. The browser remembers it until they remove it there.
- Whoever has the key has the access. If one gets into the wrong hands, remove the person and add them again.
- Use only one computer for this, and keep a copy of `~/private-photos` in a safe place. It has all keys: without it, everyone needs a new one.

## What it protects against

- Anyone can download the encrypted files, but not open them. They see how many photos and people there are and the rough size of each photo, but no names, places or years.
- Each photo has a random secret of its own. It is encrypted with AES-256 and then signed with HMAC-SHA-512, so nobody can change it unnoticed. The list of photos has the secrets of the photos, and its own secret is encrypted for each person with their key (HKDF with SHA-512). A key has 512 random bits, so nobody can guess one.
- `manage.sh` leaves the encryption to OpenSSL and never passes it a key as an option, because other users of the computer could see that.
- Quantum computers do not help to open the files: they threaten public-key methods such as RSA and elliptic curves, and there is none here. AES-256 and SHA-512 are among the methods that the NSA approves against them (CNSA 2.0).
- Everything gets new keys and file names each time you publish, and the old files are deleted from GitHub. So a removed person can open neither the new photos nor the old ones on the website.

## What it cannot prevent

- A person with access can save photos or pass on their key.
- Someone who saved the encrypted files earlier can still open those with a key that was valid then.
- Whoever can change this repository or the website can change the scripts that open the photos. Protect your GitHub account with a passkey or two-factor authentication.
