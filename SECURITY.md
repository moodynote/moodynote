# Security

## Reporting a vulnerability

Report it in private, through GitHub. An issue, a discussion and a pull request are read by
everyone, so none of them is the place.

On the repository's page open **Security and quality**, which a narrow window keeps behind
"More", and press **Report a vulnerability**. What helps most in the form:

- what you found, and what someone could do with it;
- the steps that show it, or a proof of concept;
- the version, which `/api/health` answers, or the commit the instance was built from;
- whether it takes an account, and with which role.

The report opens an advisory that only you and the maintainers read. The fix is worked out
there, with you if you like. Once a release carries it the advisory is published, with your name
on it unless you would rather not.

## Which versions are fixed

The latest release. An older one is fixed by upgrading, which
[`docs/SELF-HOSTING.md`](docs/SELF-HOSTING.md#upgrading) describes.

## What counts

A fault in the code of this repository: the API, the realtime service, the worker, the web app
and the compose files in [`infra/`](infra/).

- **An instance someone else runs** is its administrator's to hear about. A fault that is
  Moodynote's is the same on every instance, and is reported as above.
- **A fault in a dependency** goes to its own project, unless the way Moodynote uses it is what
  opens the hole.
- **Some trade-offs were taken on purpose**: a sign-in limit that can be aimed at one account,
  and a cookie for pictures that outlives its session by up to an hour. One of them found to be
  worse than it is written here is worth a report.
