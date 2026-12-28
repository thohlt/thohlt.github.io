# Private photos and videos

Private photos and videos appear on the photos page only for people with a key. They are encrypted on your computer, and GitHub only ever gets the encrypted files.

## Once

Install the [GitHub CLI](https://cli.github.com), ImageMagick 7 and `jq`, and sign in with `gh auth login`. On Arch Linux: `sudo pacman -S github-cli imagemagick jq`. Videos also need FFmpeg (`ffmpeg`).

## Photos

Put them into folders by year and place, in `private-photos` in your home folder. Then run `./private-photos/manage.sh publish`.

```
~/private-photos/photos/2026/Oslo, Norway/DSC01234.JPG
```

Only new photos are made smaller, encrypted and uploaded. The script recognizes the others by their content (SHA-256), so you can also rename or move them. After an interruption, publish again, and it goes on where it stopped.

Videos go into the same folders, as MTS, MP4 or MOV. Browsers do not play MTS, so the script makes a version that plays everywhere (H.264 in Full HD, about 60 MB per minute). This can take as long as the video itself, but only once. If GitHub stops a very long upload, publish again an hour later: it goes on with the missing files. Your file is published too, and "Original" saves it.

To take a photo or video offline, delete it there and publish again.

Your file is published too, encrypted and unchanged, behind the link "Original" in the viewer. People with a key also get what the camera or phone wrote into it, which can be the exact place. The smaller versions and the converted videos have none of that.

The website itself has only the smaller versions, about 0.8 MB per photo. Together they can have 800 MB, because GitHub Pages allows 1 GB for the whole website, so there is room for about 1,000 photos.

The originals and the videos are in the [release](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) `private-originals`. A photo needs one encrypted file there. A video needs one for every 8 seconds, so that it starts before all of it is loaded, and one for every 64 MB of its original. A release can have 1,000 files, which is enough for about an hour and a half of video, and GitHub limits neither their total size nor the downloads. Each original is uploaded only once. When you delete a photo and publish, its file is deleted, and GitHub keeps no older version that anyone could open.

## People

```sh
./private-photos/manage.sh add "Anna"      # prints a key for Anna
./private-photos/manage.sh remove "Anna"   # everyone else keeps their access
./private-photos/manage.sh list
```

- After `remove`, every file gets a new secret and is uploaded again. Until the originals are there, the link "Original" does not work for the others.
- Each command waits until the website shows the change. Someone is removed only when it says "Done".
- Give everyone a key of their own, so you can remove one person later. Send it in an encrypted messenger such as Signal.
- They paste it on the photos page behind the padlock. The browser remembers it until they remove it there.
- Whoever has the key has the access. If one gets into the wrong hands, remove the person and add them again.
- Use only one computer for this, and keep a copy of `~/private-photos` in a safe place. It has all keys: without `people.json`, everyone needs a new one, and without `originals.json` and `website.json`, everything is encrypted and uploaded again. The folder `smaller` has the smaller versions and the converted videos, and can be made again.

## What it protects against

- Anyone can download the encrypted files, but not open them. They see roughly how many photos, videos and people there are, the rough size of each photo and which ones were published together, but no names, places or years.
- Each photo has a random secret of its own. It is encrypted with AES-256 and then signed with HMAC-SHA-512, so nobody can change it unnoticed. The list of photos has the secrets of the photos, and its own secret is encrypted for each person with their key (HKDF with SHA-512). A key has 512 random bits, so nobody can guess one.
- `manage.sh` leaves the encryption to OpenSSL and never passes it a key as an option, because other users of the computer could see that.
- Quantum computers do not help to open the files: they threaten public-key methods such as RSA and elliptic curves, and there is none here. AES-256 and SHA-512 are among the methods that the NSA approves against them (CNSA 2.0).
- Every file gets a new secret and name when you remove someone, and the old files are deleted from GitHub. So a removed person can open neither the new photos nor the old ones. The list of photos gets a new secret each time you publish.
- Browsers let a page load files of a release only as a script. So the originals are scripts that hold nothing but encrypted data. They run in a frame that can reach neither the page nor the saved key, and the page checks their signature.

## What it cannot prevent

- A person with access can save photos or pass on their key.
- Someone who saved the encrypted files earlier can still open those with a key that was valid then.
- Whoever can change this repository or the website can change the scripts that open the photos. Protect your GitHub account with a passkey or two-factor authentication.
