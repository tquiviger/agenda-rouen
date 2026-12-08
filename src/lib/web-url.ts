/** The normalized URL if `value` is an absolute http(s) URL, else "". Scraped links feed hrefs and .ics URL lines. */
export function webUrl(value: string): string {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}
