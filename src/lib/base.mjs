// Where the site is served from: "" at a domain's root, "/avium-anthology" as a GitHub project site. Every address the
// site writes for one of its own pages or files goes through url().
export const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/$/, '');
export const url = (path) => BASE + path;
