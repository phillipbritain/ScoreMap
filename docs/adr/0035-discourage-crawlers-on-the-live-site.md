# Discourage crawlers on the live site

Anyone with the URL can open ScoreMap. We want the live site to stay out of search results and discourage AI and scraper crawlers while keeping shared link previews and ordinary HTTP tools working.

The server attaches `X-Robots-Tag: noindex, nofollow, noarchive` to every response it serves, and the page includes the matching robots meta tag. The server returns a plain 403 for known crawlers and User-Agents containing `bot`, `crawler` or `spider`, with exceptions for link-preview fetchers.

Anyone can fetch `/robots.txt`. It uses the same named AI and scraper list as the server block. Search engines are free to crawl under those rules so they can see the 403. A robots.txt disallow can leave a bare URL in search results when another page links to it. [Google's robots.txt guide](https://developers.google.com/search/docs/crawling-indexing/robots/intro), [Google's HTTP status guide](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes).

The deterrent relies on voluntary crawler behavior and self-reported User-Agents. A crawler that sends an ordinary browser User-Agent can read the same public content as any viewer.
