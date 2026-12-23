# Signing SnapShelf for Windows

SnapShelf's Windows builds are currently **unsigned** unless signing credentials
are configured. That is why Microsoft Defender SmartScreen shows:

> Von Microsoft Defender SmartScreen wurde der Start einer unbekannten App
> verhindert. Die Ausführung dieser App stellt u. U. ein Risiko für den PC dar.

or in English:

> Windows protected your PC — Microsoft Defender SmartScreen prevented an
> unrecognized app from starting.

This is a **reputation/identity warning**, not a malware detection. It cannot be
removed by changing the app's code, version metadata, icon, installer settings,
or by using a self-signed certificate. Windows shows it because the publisher
is unknown and the file has no Authenticode signature/reputation.

## For users right now

Only download SnapShelf from the official GitHub Releases page:

https://github.com/viethungchu/SnapShelf/releases/latest

On the SmartScreen dialog:

1. Click **Weitere Informationen** / **More info**.
2. Click **Trotzdem ausführen** / **Run anyway**.

On Windows 11 the button may appear after expanding the dialog details.

## What the repository already supports

`.github/workflows/release.yml` automatically enables Authenticode signing when
these GitHub Actions repository secrets exist:

| Secret | Value |
| --- | --- |
| `WINDOWS_CSC_LINK` | Base64-encoded `.pfx` code-signing certificate, or a URL to the certificate file |
| `WINDOWS_CSC_KEY_PASSWORD` | Password for the `.pfx` certificate |

When `WINDOWS_CSC_LINK` is set, the workflow passes `CSC_LINK` and
`CSC_KEY_PASSWORD` to `electron-builder`, which signs:

- `SnapShelf.exe` inside the packaged app
- `SnapShelf-Setup-<version>.exe` (NSIS installer)
- `SnapShelf-<version>-portable.exe` (portable executable)

The workflow then checks every `release/*.exe` with
`Get-AuthenticodeSignature` and fails the build if a signature is not `Valid`.
Without the secret it warns and publishes unsigned builds as before.

To add the secrets after obtaining a `.pfx`:

```powershell
# Windows PowerShell: base64-encode the .pfx
[Convert]::ToBase64String([IO.File]::ReadAllBytes("SnapShelf-CodeSigning.pfx")) |
  Set-Content -NoNewline "SnapShelf-CodeSigning.base64.txt"
```

Then add the repository secrets in GitHub:
`Settings → Secrets and variables → Actions → New repository secret`.

You can also use `gh secret set` if you have GitHub CLI installed:

```powershell
gh secret set WINDOWS_CSC_LINK < SnapShelf-CodeSigning.base64.txt
gh secret set WINDOWS_CSC_KEY_PASSWORD
```

After that, the next tagged release is signed automatically.

## Which certificate/service should I choose?

SmartScreen reputation is separate from having a signature: a brand-new
certificate can still show a warning until Microsoft observes a consistent
publisher and download history. Signing is required for reputation to build.

### 1. SignPath Foundation — free for open source (recommended for SnapShelf)

[SignPath Foundation](https://signpath.org/) provides free code signing for
qualifying open-source projects. SignPath keeps the private key in an HSM and
signs only builds produced by the project's GitHub Actions workflow.

What the maintainer must do:

1. Apply at <https://signpath.org/apply> with the repository URL
   (`https://github.com/viethungchu/SnapShelf`), MIT license, and a public code
   signing policy page (see the policy section below).
2. Install the SignPath GitHub App and configure a SignPath project linked to
   this repository and its GitHub-hosted workflow.
3. Add the SignPath API token/organization/project identifiers to GitHub
   secrets/variables and wire the SignPath signing action or a custom
   electron-builder `sign` hook into the release workflow.
4. Approve each release's signing request in SignPath.

SignPath's certificate is shared by many open-source projects, so it is often
recognized quickly by SmartScreen. Because SignPath signs remotely, the current
`CSC_LINK` secrets path above is for traditional PFX certificates; SignPath
needs the extra workflow/custom-sign integration described in SignPath's docs.

### 2. Azure Artifact Signing (formerly Trusted Signing)

Microsoft's managed signing service costs about **US$9.99/month** (Basic plan,
5,000 signatures/month). It requires a paid Azure subscription, identity
validation (typically 1–30 business days), and has geographic restrictions:
public-trust certificates are available to organizations in the US, Canada,
EU, UK, Australia, New Zealand, Japan, South Korea, Singapore, Switzerland,
Norway and Israel; individual developers must be in the US or Canada.

electron-builder supports it through `win.azureSignOptions` plus Azure
credentials/OIDC in the workflow (`azure/login`). This is not wired up in the
workflow yet; choose this option if you already have Azure infrastructure.

### 3. Traditional OV or EV code-signing certificate

Buy an OV or EV certificate from a CA such as DigiCert, Sectigo, GlobalSign or
SSL.com. OV certificates typically cost US$150–300/year and build SmartScreen
reputation over time. EV certificates are more expensive and historically had
faster SmartScreen trust. Modern CAs often issue cloud/HSM-backed certificates;
export or download the certificate as a `.pfx` and add the two secrets above.

### Do not use a self-signed certificate

A self-signed certificate still shows as an unknown publisher and cannot build
SmartScreen reputation. It does not remove the warning.

## Verify a downloaded or local build

On Windows PowerShell:

```powershell
Get-AuthenticodeSignature .\SnapShelf-Setup-<version>.exe |
  Format-List Status, StatusMessage, SignerCertificate
```

When signing works, `Status` is `Valid` and `SignerCertificate.Subject` shows
the publisher name. `NotSigned` means the build is still unsigned.

## Code signing policy (for SignPath / public documentation)

- **What is signed:** SnapShelf Windows release artifacts built by the public
  GitHub Actions workflow in this repository from a release tag: the
  `SnapShelf-Setup-<version>.exe` installer and
  `SnapShelf-<version>-portable.exe` portable executable, plus the packaged
  `SnapShelf.exe` application.
- **Who signs:** The project maintainer (`viethungchu`) or the approved signing
  service (SignPath Foundation / certificate authority) configured by the
  maintainer.
- **Build provenance:** Signing is performed only for binaries produced by
  GitHub-hosted runners from the public repository
  `https://github.com/viethungchu/SnapShelf` at a `v*` tag.
- **Approval:** Each release signing request is reviewed manually by the
  maintainer.
- **Private keys:** Never committed to the repository; cloud signing services
  hold keys in an HSM and PFX certificates are stored only in encrypted GitHub
  Actions secrets.
