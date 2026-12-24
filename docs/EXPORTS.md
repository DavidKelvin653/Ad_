# Export sizes and platform formats

Open a finished video in the app and choose **Download and export**, or `node engine/exports.mjs <id> <preset>`.

| Preset | Shape | Size | Video / sound | Checked limits |
|---|---|---|---|---|
| `720p` | any | short side 720 | quality-based / copied | |
| `1080p` | any | the final as rendered | | |
| `4k` | 16:9, 9:16, 1:1 | twice the final each way | rendered again, not enlarged | memory and disk before starting |
| `tiktok` | 9:16 | 1080x1920 | 8 Mbps / 192k | 5 s to 10 min, 500 MB, at least 516 kbps |
| `instagram-reels` | 9:16 | 1080x1920 | 8 Mbps / 128k | 3 s to 15 min, 300 MB, at most 25 Mbps |
| `instagram-feed` | 4:5, 1:1 | 1080 wide | 6 Mbps / 128k | same |
| `youtube` | 16:9 | 1920x1080 | 10 Mbps / 384k | |
| `youtube-4k` | 16:9 | 3840x2160 | 40 Mbps / 384k | |
| `youtube-shorts` | 9:16, 1:1 | 1080 wide | 10 Mbps / 384k | up to 3 min |
| `facebook-reels` | 9:16 | 1080x1920 | 8 Mbps / 192k | 3 to 90 s |
| `facebook-feed` | 4:5, 1:1, 16:9 | full size | 8 Mbps / 192k | 4 GB |

Platform files are MP4 with the index first, H.264 High, 4:2:0, constant frame rate, a closed half-second GOP, and AAC at 48 kHz. After encoding, size, length, frame rate, codecs, file size and bit rate are measured, and a file that misses its specification is refused. When the final is rendered again, older exports stop counting.

## 4K, measured

On 4 CPU cores without a GPU (the build container, 24 December 2026), through the server: a 15 s 16:9 video took 127 s, used about 5.5 GB of extra memory with three render workers, and produced 3840x2160 H.264, 450 frames, 15 MB. The YouTube 4K version then took 32 s (53 MB). The server's slowest answer meanwhile was 9 ms. With less free memory fewer workers are used, which is slower.

## Where the limits come from

Collected on 24 December 2026 from search summaries of these pages; the pages themselves could not be opened from the build machine. Platforms change their limits, so check before a paid campaign.

- YouTube: [recommended upload encoding settings](https://support.google.com/youtube/answer/1722171)
- TikTok ads: [auction in-feed](https://ads.tiktok.com/resources/help/article/tiktok-auction-in-feed-ads), [reservation in-feed](https://ads.tiktok.com/resources/help/article/tiktok-reservation-in-feed-ads-reach-frequency) (5 to 60 s)
- Facebook Reels: [publishing guide](https://developers.facebook.com/docs/video-api/guides/reels-publishing)
- Instagram Reels and Facebook feed: third-party summaries only, which disagree in places ([1](https://www.ayrshare.com/docs/media-guidelines/instagram.md), [2](https://superscale.ai/learn/meta-ad-sizes)); the stricter figure is used
- The 3-minute Shorts limit is from general knowledge, not from a page read for this table

No file has been uploaded to any platform from here, so acceptance by the platforms is untested.
