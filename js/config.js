// Settings for whoever hosts this copy of the app. Forks change these; nothing personal goes here.

// The public repository this app's code comes from. The Garmin sync job (a GitHub Action in each
// user's private data repo) downloads fitctl from here, so a fork should point it at itself.
export const APP_REPO = 'ajay1808/open-fitness-coach';

// Optional: an OAuth client ID (type "Web application") from Google Cloud, to offer direct backups
// to Google Drive. Leave empty to hide that option; backups to Files/iCloud Drive/Drive through the
// share sheet work without it. How to create one: docs/SELF-HOST.md → "Google Drive backups".
export const GOOGLE_CLIENT_ID = '';
