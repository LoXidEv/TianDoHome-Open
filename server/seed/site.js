// 自动生成，请勿手动修改；在项目根目录运行 node scripts/sync-seed.mjs 重新生成。
export default {
  "website": {
    "site": {
      "htmlLang": "zh-CN",
      "favicon": "/favicon.ico",
      "titleKey": "website.title",
      "defaultLocale": "zh",
      "fallbackLocale": "zh",
      "locales": [
        {
          "code": "zh",
          "name": "简体中文"
        },
        {
          "code": "tc",
          "name": "繁體中文"
        },
        {
          "code": "en",
          "name": "English"
        }
      ]
    },
    "assets": {
      "logo": "/img/logo/TianDoSLogo.svg",
      "titleLogo": "/img/logo/TianDoSLogo.svg",
      "avatar": "/img/logo/TianDoSLogo.svg",
      "runner": "/img/placeholder/logo.svg",
      "homeBackground": "/img/placeholder/banner.svg",
      "footerCharacters": [],
      "homeBackgroundArtist": "",
      "homeBackgroundArtistAvatar": "",
      "homeBackgroundArtistNoteKey": "",
      "homeBackgroundArtistDetail": [],
      "pageBackground": "/img/placeholder/background.svg",
      "signatureBackground": "/img/placeholder/background.svg",
      "menuIcon": "/img/icon/menu.png",
      "langIcon": "/img/icon/lang.png",
      "notFoundLeft": "/img/placeholder/cover.svg",
      "notFoundRight": "/img/placeholder/cover.svg"
    },
    "banner": {
      "enabled": true,
      "image": "/img/placeholder/banner.svg",
      "alt": "Banner",
      "overlays": [
        {
          "text": "A journey of a thousand miles begins with a single step.",
          "top": "10px",
          "left": "10px",
          "hideOnMobile": false
        },
        {
          "text": "Stay hungry, stay foolish.",
          "top": "305px",
          "right": "10px",
          "hideOnMobile": true
        }
      ]
    },
    "parallax": {
      "enabled": false,
      "opacity": 0.45,
      "blur": 6,
      "mouseStrength": 24,
      "layers": []
    },
    "gallery": {
      "enabled": false,
      "notice": "",
      "artist": {
        "avatar": "",
        "name": "",
        "intro": ""
      },
      "images": [
        {
          "src": "/img/placeholder/cover.svg",
          "alt": "sample 1"
        },
        {
          "src": "/img/placeholder/cover.svg",
          "alt": "sample 2"
        }
      ]
    },
    "navGroups": [
      {
        "id": "home",
        "nameKey": "navbar.home",
        "section": "home"
      },
      {
        "id": "about",
        "nameKey": "navbar.about",
        "section": "about"
      },
      {
        "id": "works",
        "nameKey": "navbar.works",
        "section": "works"
      },
      {
        "id": "community",
        "nameKey": "navbar.community",
        "section": "community"
      },
      {
        "id": "support",
        "nameKey": "navbar.support",
        "section": "support"
      }
    ],
    "layout": [
      {
        "type": "home",
        "id": "home"
      },
      {
        "type": "section",
        "id": "about",
        "titleKey": "title.about",
        "subtitleKey": "title.aboutSub",
        "blocks": [
          {
            "type": "about"
          },
          {
            "type": "organization"
          }
        ]
      },
      {
        "type": "section",
        "id": "works",
        "titleKey": "title.works",
        "subtitleKey": "title.worksSub",
        "blocks": [
          {
            "type": "projects",
            "id": "projects",
            "titleKey": "title.projects"
          },
          {
            "type": "resources",
            "id": "resources",
            "titleKey": "title.resources"
          },
          {
            "type": "posts",
            "id": "posts",
            "titleKey": "title.posts",
            "limit": 5
          }
        ]
      },
      {
        "type": "section",
        "id": "community",
        "titleKey": "title.community",
        "subtitleKey": "title.communitySub",
        "blocks": [
          {
            "type": "contact",
            "id": "contact",
            "titleKey": "title.contact"
          },
          {
            "type": "friend",
            "id": "friend",
            "titleKey": "title.friend"
          }
        ]
      },
      {
        "type": "section",
        "id": "support",
        "titleKey": "title.support",
        "subtitleKey": "title.supportSub",
        "blocks": [
          {
            "type": "donate",
            "id": "donate"
          }
        ]
      }
    ],
    "navbar": [
      {
        "id": "home",
        "nameKey": "navbar.home",
        "path": "/",
        "type": "internal",
        "menuOnly": false
      },
      {
        "id": "about",
        "nameKey": "navbar.about",
        "path": "/about",
        "type": "internal",
        "menuOnly": false
      },
      {
        "id": "works",
        "nameKey": "navbar.works",
        "path": "/works",
        "type": "internal",
        "menuOnly": false
      },
      {
        "id": "projects",
        "nameKey": "navbar.projects",
        "path": "/projects",
        "type": "internal",
        "menuOnly": true
      },
      {
        "id": "resources",
        "nameKey": "navbar.resources",
        "path": "/resources",
        "type": "internal",
        "menuOnly": true
      },
      {
        "id": "community",
        "nameKey": "navbar.community",
        "path": "/community",
        "type": "internal",
        "menuOnly": false
      },
      {
        "id": "contact",
        "nameKey": "navbar.contact",
        "path": "/contact",
        "type": "internal",
        "menuOnly": true
      },
      {
        "id": "friend",
        "nameKey": "navbar.friend",
        "path": "/friend",
        "type": "internal",
        "menuOnly": true
      },
      {
        "id": "support",
        "nameKey": "navbar.support",
        "path": "/support",
        "type": "internal",
        "menuOnly": false
      },
      {
        "id": "donate",
        "nameKey": "navbar.donate",
        "path": "/donate",
        "type": "internal",
        "menuOnly": true
      },
      {
        "id": "music",
        "nameKey": "navbar.music",
        "path": "/music",
        "type": "page",
        "menuOnly": true
      },
      {
        "id": "blog",
        "nameKey": "navbar.blog",
        "path": "/blog",
        "type": "page",
        "menuOnly": false
      },
      {
        "id": "signatures",
        "nameKey": "navbar.signatures",
        "path": "/signatures",
        "type": "page",
        "menuOnly": true
      },
      {
        "id": "friends",
        "nameKey": "navbar.friends",
        "path": "/friends",
        "type": "page",
        "menuOnly": false
      },
      {
        "id": "external-github",
        "name": "GitHub",
        "path": "https://github.com/yourname",
        "type": "external",
        "menuOnly": true
      },
      {
        "id": "external-email",
        "name": "Email",
        "path": "mailto:you@example.com",
        "type": "external",
        "menuOnly": true
      }
    ],
    "projects": {
      "sections": [
        {
          "id": "organization",
          "card": "organization",
          "titleKey": "title.organization",
          "subtitleKey": "title.organizationSub",
          "items": [
            {
              "titleKey": "projects.exampleOrgTitle",
              "contentKey": "projects.exampleOrgContent",
              "logo": "/img/placeholder/logo.svg",
              "link": "https://example.com"
            }
          ]
        },
        {
          "id": "activeProjects",
          "card": "showlist",
          "titleKey": "title.activeProjects",
          "subtitleKey": "title.activeProjectsSub",
          "items": [
            {
              "titleKey": "projects.exampleOneTitle",
              "contentKey": "projects.exampleOneContent",
              "logo": "/img/placeholder/logo.svg",
              "link": "https://example.com/project-one"
            },
            {
              "titleKey": "projects.exampleTwoTitle",
              "contentKey": "projects.exampleTwoContent",
              "logo": "/img/placeholder/logo.svg",
              "link": "https://example.com/project-two"
            }
          ]
        },
        {
          "id": "customDemo",
          "enabled": false,
          "component": "NoticeCard",
          "props": {
            "titleKey": "custom.demoTitle",
            "contentKey": "custom.demoContent"
          }
        }
      ]
    },
    "resources": {
      "titleKey": "title.resources",
      "subtitleKey": "title.resourcesSub",
      "items": [
        {
          "id": "example-resource",
          "title": "示例资源",
          "summary": "替换为你自己的第一个资源，封面与下载地址按需填写",
          "version": "v1.0.0",
          "description": [
            "这里是资源的完整介绍，可以在详情弹窗里查看。",
            "把 resources.items 换成你自己的条目即可，不需要时可以删掉这一项。"
          ],
          "cover": "/img/placeholder/cover.svg",
          "tags": [
            "Sample"
          ],
          "link": "https://example.com"
        }
      ]
    },
    "about": {
      "titleKey": "title.about",
      "subtitleKey": "title.aboutSub",
      "cards": [
        {
          "id": "profile",
          "component": "AboutProfile",
          "props": {
            "desktopImage": "/img/placeholder/banner.svg",
            "mobileImage": "/img/placeholder/banner.svg",
            "ocArtist": "",
            "ocArtistAvatar": "",
            "ocArtistDetail": [],
            "skillsImage": "https://skillicons.dev/icons?i=html,css,js,ts,vue,vite,nodejs,git&theme=light",
            "heading": {
              "zh": "关于我",
              "tc": "關於我",
              "en": "About Me"
            },
            "roles": {
              "zh": "开发者 · 设计爱好者",
              "tc": "開發者 · 設計愛好者",
              "en": "Developer · Design enthusiast"
            },
            "intro": {
              "zh": [
                "这里写一段自我介绍，可以分多段，每一段是一条列表项。",
                "在 src/config/website.jsonc 的 about.cards 里修改，改完保存就会热更新。"
              ],
              "tc": [
                "這裡寫一段自我介紹，可以分多段，每一段是一條列表項。",
                "在 src/config/website.jsonc 的 about.cards 裡修改，改完儲存就會熱更新。"
              ],
              "en": [
                "Write a short introduction here; each string becomes one item in the list.",
                "Edit about.cards in src/config/website.jsonc and the dev server updates instantly."
              ]
            },
            "ocTitle": {
              "zh": "资料卡",
              "tc": "資料卡",
              "en": "Profile"
            },
            "ocSubtitle": {
              "zh": "Profile",
              "tc": "Profile",
              "en": "Profile"
            },
            "placeholder": {
              "zh": "待补充",
              "tc": "待補充",
              "en": "TBD"
            },
            "ocFields": [
              {
                "label": {
                  "zh": "名称",
                  "tc": "名稱",
                  "en": "Name"
                },
                "value": {
                  "zh": "你的名字",
                  "tc": "你的名字",
                  "en": "Your Name"
                }
              },
              {
                "label": {
                  "zh": "所在地",
                  "tc": "所在地",
                  "en": "Location"
                },
                "value": {
                  "zh": "地球",
                  "tc": "地球",
                  "en": "Earth"
                }
              },
              {
                "label": {
                  "zh": "爱好",
                  "tc": "愛好",
                  "en": "Hobbies"
                },
                "value": {
                  "zh": "写代码、拍照、听歌",
                  "tc": "寫程式、拍照、聽歌",
                  "en": "Coding, photography, music"
                }
              },
              {
                "label": {
                  "zh": "简介",
                  "tc": "簡介",
                  "en": "Bio"
                },
                "value": "",
                "wide": true
              }
            ]
          }
        },
        {
          "id": "codetime",
          "enabled": false,
          "component": "CodeTimeCard",
          "props": {}
        }
      ]
    },
    "contact": {
      "titleKey": "title.contact",
      "subtitleKey": "title.contactSub",
      "links": [
        {
          "id": "github",
          "title": "GitHub",
          "link": "https://github.com/yourname",
          "logo": "/img/logo/GitHub.svg"
        },
        {
          "id": "email",
          "title": "Email",
          "link": "mailto:you@example.com",
          "logo": "/img/logo/Email.svg"
        }
      ]
    },
    "friend": {
      "titleKey": "title.friend",
      "subtitleKey": "title.friendSub",
      "shuffle": true,
      "self": {
        "name": "我的小站",
        "desc": "一句话介绍你的站点",
        "avatar": "/img/placeholder/logo.svg",
        "link": "https://example.com/"
      },
      "links": [
        {
          "title": "示例友链 A",
          "content": "这里显示对方站点的简介",
          "logo": "/img/placeholder/logo.svg",
          "link": "https://example.com/"
        },
        {
          "title": "示例友链 B",
          "content": "替换成真实的友链即可",
          "logo": "/img/placeholder/logo.svg",
          "link": "https://example.org/"
        }
      ]
    },
    "donate": {
      "image": "/img/placeholder/cover.svg",
      "stats": []
    },
    "organization": {
      "avatars": []
    },
    "blog": {
      "enabled": true,
      "comments": {
        "enabled": false,
        "envId": "https://twikoo.example.com/",
        "cdn": "https://cdn.jsdelivr.net/npm/twikoo@1/dist/twikoo.min.js"
      }
    },
    "music": {
      "apiBase": "https://your-music-api.example.com",
      "playlistId": "",
      "level": "standard",
      "limit": 1000,
      "maxAttempts": 3,
      "retryDelay": 1200
    },
    "features": {
      "moeCounter": {
        "enabled": false,
        "src": "https://count.getloli.com/@yourname?theme=booru-ve&padding=7&offset=0&align=top&scale=1&pixelated=1&darkmode=auto",
        "showDuration": 5000
      }
    }
  },
  "theme": {
    "textColor": "#474440",
    "themeColor": "#be9d77",
    "themeColor2": "#f7f7f7",
    "themeColor3": "#f0f0f0",
    "logoBackground": "#f3f3f3",
    "borderColor": "#be9d776c",
    "backgroundColor": "#ffffff",
    "navbarHover": "#be9d771a",
    "navbarHover2": "#47444011",
    "backgroundColorNavbar": "#ffffffea",
    "backgroundColorOc": "#ffffff88",
    "borderRadius": "10px",
    "easeOut": "cubic-bezier(0.16, 1, 0.3, 1)",
    "easeInOut": "cubic-bezier(0.65, 0, 0.35, 1)",
    "durationFast": "0.5s",
    "durationBase": "0.35s",
    "durationSlow": "0.5s",
    "motionDuration": "0.7s",
    "motionBlur": "10px",
    "motionDistance": "20px",
    "foldAngle": "18deg",
    "motionStagger": "45ms"
  },
  "locales": {
    "en": {
      "website": {
        "title": "My Site - Notes & Stories",
        "name": "My Site",
        "slogan": "Notes on code, design and daily life",
        "copyright": "© {year} Your Name"
      },
      "footer": {
        "aria": "Footer",
        "designCredit": "Designed & built with care · © {year} Your Name"
      },
      "navbar": {
        "home": "Home",
        "about": "About",
        "projects": "Projects",
        "resources": "Resources",
        "works": "Works",
        "community": "Community",
        "support": "Support",
        "donate": "Donate",
        "contact": "Contact",
        "friend": "Friends",
        "blog": "Blog",
        "music": "Music",
        "signatures": "Signatures",
        "friends": "Friends Circle",
        "switchPage": "Switch page",
        "dashboard": "Dashboard",
        "menu": {
          "inside": "Internal",
          "outside": "External"
        }
      },
      "title": {
        "organization": "Organization",
        "organizationSub": "Organization",
        "activeProjects": "Active Projects",
        "activeProjectsSub": "Active-Projects",
        "aiProjects": "AI Projects",
        "aiProjectsSub": "AI-Projects",
        "contact": "Contact",
        "contactSub": "Contact",
        "friend": "Friends",
        "friendSub": "Friends",
        "music": "Music",
        "musicSub": "Music",
        "signatures": "Signatures",
        "signaturesSub": "Signatures",
        "about": "About Me",
        "aboutSub": "About",
        "projects": "Projects",
        "projectsSub": "Projects",
        "donate": "Donate",
        "donateSub": "Donate",
        "resources": "Resources",
        "resourcesSub": "Resources",
        "posts": "Recent Posts",
        "gallery": "Artworks",
        "boss": "Gallery",
        "works": "Works",
        "worksSub": "Works",
        "community": "Community",
        "communitySub": "Community",
        "support": "Support",
        "supportSub": "Support"
      },
      "organization": {
        "officialWebsite": "Official Website"
      },
      "home": {
        "logo": "Logo",
        "artistRole": "Illustrator",
        "aboutIntro": "Meet the organizations and projects behind this site",
        "donateIntro": "Your support keeps us improving",
        "contactIntro": "Messaging · Community · Open source · Videos · Email",
        "friendIntro": "Exchange links and share fun things together"
      },
      "friends": {
        "title": "Friends Circle",
        "subtitle": "Latest posts from subscribed RSS feeds across friends' sites",
        "refresh": "Refresh",
        "refreshing": "Refreshing…",
        "loading": "Loading friends circle…",
        "updatedAt": "Updated {time}",
        "allSources": "All",
        "readMore": "Read original",
        "empty": "No posts to show yet",
        "emptySources": "No RSS feeds subscribed yet. Add sources in the dashboard.",
        "loadFailed": "Failed to load friends circle. Please try again later.",
        "unnamedSource": "Untitled source",
        "wallIntro": "Drag the wall to browse the latest posts from friends' sites; click a card to open the original",
        "sourcesCount": "{count} sources",
        "itemsCount": "{count} posts"
      },
      "projects": {
        "exampleOrgTitle": "Example Organization",
        "exampleOrgContent": "Introduce the organization or team you are part of",
        "exampleOneTitle": "Project One",
        "exampleOneContent": "One line about what this project does",
        "exampleTwoTitle": "Project Two",
        "exampleTwoContent": "Replace it with your own project"
      },
      "custom": {
        "missing": "Custom component not found: {name}",
        "demoTitle": "Custom Component Example",
        "demoContent": "Add a .vue file under src/components/custom/ and reference it by name in the config."
      },
      "donate": {
        "title": "Donate",
        "subtitle": "Your support drives us to keep improving",
        "thanks": "Thank you for your support. I'll keep creating better things.",
        "wechatQr": "WeChat Payment QR Code",
        "statsTotal": "Total sponsorship",
        "statsSponsors": "Sponsors"
      },
      "music": {
        "playlist": "Playlist",
        "loadingPlaylist": "Loading playlist…",
        "loadingTrack": "Loading track…",
        "playlistError": "Failed to load the playlist. Please try again later.",
        "retry": "Retry",
        "empty": "No tracks in this playlist",
        "retrying": "Playback failed. Retrying ({current}/{total})…",
        "playFailed": "This track is temporarily unavailable. Please try again later or choose another track.",
        "offline": "Network disconnected. Please check your connection and try again.",
        "playBlocked": "Autoplay was blocked. Please press play.",
        "lyricLoading": "Loading lyrics…",
        "lyricEmpty": "No lyrics available",
        "unknownArtist": "Unknown artist",
        "tracks": "{count} tracks",
        "nowPlaying": "Now Playing",
        "paused": "Paused",
        "tapAgainToPause": "Tap to pause",
        "tapAgainToPlay": "Tap to play",
        "progress": "Playback progress",
        "previous": "Previous",
        "next": "Next",
        "play": "Play",
        "pause": "Pause",
        "close": "Close"
      },
      "musicPage": {
        "chooseTitle": "Music",
        "openPage": "Music Page",
        "openPlayer": "Open player only",
        "openWall": "Go to music page"
      },
      "blog": {
        "title": "Blog",
        "loading": "Loading blog posts",
        "detailLoading": "Loading article…",
        "subtitle": "Notes & Stories",
        "intro": "Notes on design, code and the quiet parts of life. Pick anything that catches your eye.",
        "all": "All",
        "readMore": "Read article",
        "empty": "No articles yet",
        "emptyHint": "Come back later.",
        "notFound": "Article not found",
        "notFoundHint": "It may have been moved or removed.",
        "backToList": "Back to blog",
        "readingTime": "{count} min read",
        "posts": "{count} articles",
        "prev": "Previous",
        "next": "Next",
        "detailTitle": "Article",
        "commentsTitle": "Comments",
        "commentsHint": "Leave a thought",
        "commentsLoading": "Loading comments…",
        "commentsError": "Comments failed to load. Please try again later.",
        "searchPlaceholder": "Search posts…",
        "clearSearch": "Clear search",
        "searchEmpty": "No matching posts found",
        "searchMatchExcerpt": "Excerpt",
        "searchMatchCategory": "Category",
        "searchMatchTags": "Tags",
        "searchMatchBody": "Body",
        "licenseTitle": "License",
        "licenseDesc": "You may share and adapt this work with attribution, for non-commercial purposes only, under the same license.",
        "origin": {
          "original": "Original",
          "repost": "Repost",
          "collected": "Collected online",
          "originalNote": "This article is original work by the author.",
          "repostNote": "This article is a repost. All rights belong to the original author.",
          "collectedNote": "This article was collected from the internet for learning and sharing. All rights belong to the original author.",
          "source": "Source"
        },
        "subscribe": "Subscribe"
      },
      "resources": {
        "visit": "Visit",
        "download": "Download",
        "detail": "Details",
        "close": "Close",
        "empty": "No resources yet. Stay tuned",
        "noDescription": "No further description",
        "meta": {
          "version": "Version",
          "updated": "Updated",
          "size": "Size",
          "license": "License",
          "platform": "Platform"
        }
      },
      "gallery": {
        "notice": "Sample images. Replace them with your own work and put your license note here.",
        "empty": "Artworks are on the way"
      },
      "codetime": {
        "title": "Code Time",
        "subtitle": "Code Time",
        "hours": "hrs",
        "minutes": "mins",
        "loading": "Fetching coding time…",
        "failed": "Coding time is unavailable",
        "note": "Total coding time · Data from codetime.dev"
      },
      "signature": {
        "page": {
          "title": "Signature Wall",
          "subtitle": "Signature Wall",
          "desc": "Every handwritten signature floats here like a sheet of paper. Click a card to read the message and submission time.",
          "count": "{count} signatures",
          "backHome": "Back to home",
          "loading": "Loading signatures…",
          "loadFailed": "Failed to load signatures. Please try again later.",
          "retry": "Retry",
          "empty": "No signatures yet. Click \"Sign here\" in the navigation bar to leave the first star.",
          "loadMore": "Load more",
          "loadingMore": "Loading…",
          "noMore": "You've reached the end",
          "viewDetail": "View details",
          "detailTitle": "Signature details",
          "submittedAt": "Submitted at",
          "close": "Close"
        },
        "studio": {
          "open": "Sign here",
          "title": "Leave your signature",
          "subtitle": "Sign here",
          "close": "Close",
          "canvasAria": "Handwriting signature canvas",
          "canvasHint": "Draw your signature here",
          "undo": "Undo",
          "clear": "Clear",
          "messageLabel": "Message",
          "messagePlaceholder": "Write something (up to 200 characters)",
          "tokenLabel": "Signature token",
          "tokenPlaceholder": "Enter the signature token from the site owner",
          "submit": "Submit",
          "submitting": "Submitting…",
          "tokenChecking": "Verifying token…",
          "tokenValid": "Token valid",
          "tokenUnlimited": "Unlimited uses",
          "tokenRemaining": "Remaining uses: {count}",
          "tokenBoundCampaign": "Bound project: {name}",
          "draftRestored": "Restored your unfinished draft",
          "msgNeedSignature": "Please draw your signature first",
          "msgNeedMessage": "Please enter a message",
          "msgNeedToken": "Please enter your signature token",
          "msgMessageTooLong": "Message can be at most {max} characters",
          "msgSignatureInvalid": "Invalid signature format. Please clear and try again.",
          "msgSignatureTooLarge": "Signature is too large. Please clear and try again.",
          "msgTokenInvalid": "Invalid signature token. Please check and try again.",
          "msgTokenRevoked": "This signature token has been disabled.",
          "msgTokenExpired": "This signature token has expired.",
          "msgTokenUsedUp": "This signature token has reached its usage limit.",
          "msgSubmitSuccess": "Signature submitted. Thanks for leaving your mark!",
          "msgSubmitFailed": "Failed to submit. Please try again later.",
          "successTitle": "Signature submitted",
          "successDesc": "Thanks for leaving your mark. Your signature is now on the wall.",
          "rewardTag": "Reward",
          "rewardLink": "Claim reward",
          "rewardCopy": "Copy code",
          "rewardCopied": "Copied",
          "rewardDone": "Done",
          "lotteryTitle": "Lottery",
          "lotteryPrize": "Prize: {prize}",
          "lotteryPrizes": "Prizes: {list}",
          "lotteryNoWin": "No-win chance: {percent}%",
          "lotteryWinnersLeft": "Winners left: {count}",
          "lotteryEndsAt": "Ends at: {time}",
          "lotteryEnded": "This lottery has ended",
          "lotteryDrawCountHint": "Auto draw once {count} participants join",
          "lotteryDrawTimeHint": "Auto draw at the deadline",
          "lotteryPendingTitle": "You're in!",
          "lotteryPendingDesc": "The draw result will be emailed to {email}",
          "lotteryCountdown": "Enter your email within {time}; eligibility is forfeited when the countdown ends",
          "lotteryForfeit": "The 15-minute participation window has passed; eligibility is forfeited",
          "lotteryEmailLabel": "Notification email",
          "lotteryEmailPlaceholder": "Enter your email for the result",
          "lotteryJoin": "Join the lottery",
          "lotteryJoining": "Drawing…",
          "lotteryWon": "Congratulations, you won!",
          "lotteryLose": "Not a winner this time",
          "lotteryMailSent": "The result has been sent to {email}",
          "lotteryMailFailed": "Email was not delivered ({error})",
          "msgLotteryEmailRequired": "Please enter your email",
          "msgLotteryEmailInvalid": "Invalid email address",
          "msgLotteryJoined": "This signature has already joined the lottery",
          "msgLotteryEmailJoined": "This email has already joined the lottery (one entry per person)",
          "msgLotteryUnavailable": "This campaign has no lottery enabled",
          "msgLotteryEnded": "The lottery has ended",
          "msgLotteryForfeit": "The participation window has passed; eligibility has expired",
          "msgLotteryFailed": "Failed to join the lottery. Please try again later."
        }
      },
      "friend": {
        "applyTitle": "Friend Link Application",
        "applyDesc": "Friend links are welcome. Fill in the form below and the site owner will review it manually; approved sites will appear in the friend links list. If you leave an email, you will be notified of the result.",
        "applyAction": "Go to Contact",
        "applySubmit": "Apply for a friend link",
        "applyClose": "Hide application form",
        "selfTitle": "My Site Info",
        "name": "Site name",
        "desc": "Description",
        "avatar": "Avatar URL",
        "link": "Site URL",
        "copy": "Copy",
        "copied": "Copied",
        "formTitle": "Site name",
        "formTitlePlaceholder": "e.g. My Site",
        "formUrl": "Site URL",
        "formDesc": "Description",
        "formDescPlaceholder": "One sentence about your site",
        "formAvatar": "Avatar URL (optional)",
        "formAvatarPlaceholder": "https://example.com/avatar.png",
        "formEmail": "Email (optional)",
        "formEmailPlaceholder": "Used to receive the review result",
        "formMessage": "Message (optional)",
        "formMessagePlaceholder": "Anything you want to say…",
        "formSubmit": "Submit application",
        "formSending": "Submitting…",
        "formNote": "Applications are reviewed manually; leave an email to get the result by mail.",
        "formRequired": "Please fill in the site name, URL and description",
        "formSuccess": "Application submitted. Please wait for review.",
        "formFailed": "Submission failed. Please try again later.",
        "msgExists": "This site is already in the friend links",
        "msgPending": "An application for this site is already pending"
      },
      "runner": {
        "score": "★ {collected} / {total}",
        "controls": "A / D move · W / Space jump · S crouch & drop · Esc exit",
        "win": "Cleared!",
        "winSub": "Press Esc to exit",
        "hintTitle": "Easter egg",
        "hintTip": "Type the sequence in order; a wrong key restarts it"
      },
      "notfound": {
        "title": "404 Page Not Found",
        "subtitle": "Lost on the edge of the Internet",
        "back": "Click! (Back to Home)"
      },
      "motion": {
        "short": "Motion",
        "tip": "Scroll animations may cause stutter. Disable the blur effect while scrolling content?",
        "keep": "Keep enabled",
        "disable": "Disable",
        "toggle": "Scroll motion",
        "on": "On",
        "off": "Off"
      },
      "parallaxView": {
        "toggle": "Parallax view",
        "on": "On",
        "off": "Off"
      }
    },
    "tc": {
      "website": {
        "title": "我的小站 - 記錄與分享",
        "name": "我的小站",
        "slogan": "記錄程式、設計與生活裡的一些片段",
        "copyright": "© {year} 你的名字"
      },
      "footer": {
        "aria": "頁尾",
        "designCredit": "Designed & built with care · © {year} 你的名字"
      },
      "navbar": {
        "home": "首頁",
        "about": "關於",
        "projects": "專案",
        "resources": "資源",
        "works": "作品",
        "community": "交流",
        "support": "支持",
        "donate": "贊助",
        "contact": "聯絡",
        "friend": "友站",
        "blog": "部落格",
        "music": "音樂",
        "signatures": "簽名牆",
        "friends": "朋友圈",
        "switchPage": "切換頁面",
        "dashboard": "後台",
        "menu": {
          "inside": "站內",
          "outside": "站外"
        }
      },
      "title": {
        "organization": "所屬組織",
        "organizationSub": "Organization",
        "activeProjects": "進行中專案",
        "activeProjectsSub": "Active-Projects",
        "aiProjects": "AI 專案",
        "aiProjectsSub": "AI-Projects",
        "contact": "聯絡",
        "contactSub": "Contact",
        "friend": "友站",
        "friendSub": "Friends",
        "music": "音樂",
        "musicSub": "Music",
        "signatures": "簽名牆",
        "signaturesSub": "Signatures",
        "about": "關於我",
        "aboutSub": "About",
        "projects": "專案",
        "projectsSub": "Projects",
        "donate": "贊助",
        "donateSub": "Donate",
        "resources": "資源",
        "resourcesSub": "Resources",
        "posts": "最近文章",
        "gallery": "藝術作品",
        "boss": "插畫集",
        "works": "作品",
        "worksSub": "Works",
        "community": "交流",
        "communitySub": "Community",
        "support": "支持",
        "supportSub": "Support"
      },
      "organization": {
        "officialWebsite": "官方網站"
      },
      "home": {
        "logo": "標誌",
        "artistRole": "畫師",
        "aboutIntro": "從組織與專案，認識站點背後的故事",
        "donateIntro": "您的支持，讓我們持續進步",
        "contactIntro": "即時通訊 · 社群 · 開源 · 影片 · 郵件",
        "friendIntro": "交換友站，一起分享有趣內容"
      },
      "friends": {
        "title": "朋友圈",
        "subtitle": "來自友站 RSS 訂閱的最新文章，自動抓取並聚合展示",
        "refresh": "重新整理",
        "refreshing": "重新整理中…",
        "loading": "正在載入朋友圈…",
        "updatedAt": "更新於 {time}",
        "allSources": "全部",
        "readMore": "閱讀原文",
        "empty": "暫時沒有可展示的文章",
        "emptySources": "還沒有訂閱任何 RSS，請先在後台新增訂閱源",
        "loadFailed": "載入朋友圈失敗，請稍後重試",
        "unnamedSource": "未命名訂閱源",
        "wallIntro": "拖曳牆面瀏覽來自友站的最新文章，點擊卡片可直達原文",
        "sourcesCount": "{count} 個訂閱源",
        "itemsCount": "共 {count} 篇文章"
      },
      "projects": {
        "exampleOrgTitle": "示例組織",
        "exampleOrgContent": "這裡介紹你所在的組織或團隊，一兩句話即可",
        "exampleOneTitle": "專案一",
        "exampleOneContent": "一句話介紹這個專案在做什麼",
        "exampleTwoTitle": "專案二",
        "exampleTwoContent": "繼續替換成自己的專案"
      },
      "custom": {
        "missing": "找不到自訂元件：{name}",
        "demoTitle": "自訂元件範例",
        "demoContent": "在 src/components/custom/ 新增 .vue 檔案，即可在設定中透過元件名稱引用。"
      },
      "donate": {
        "title": "贊助",
        "subtitle": "您的支持，讓我們持續進步",
        "thanks": "感謝你的支持，我會繼續做出更好的作品。",
        "wechatQr": "微信收款條碼",
        "statsTotal": "全平台贊助統計",
        "statsSponsors": "贊助人數"
      },
      "music": {
        "playlist": "歌單",
        "loadingPlaylist": "正在載入歌單…",
        "loadingTrack": "正在載入歌曲…",
        "playlistError": "歌單載入失敗，請稍後重試",
        "retry": "重試",
        "empty": "歌單中暫無歌曲",
        "retrying": "播放失敗，正在重試（{current}/{total}）…",
        "playFailed": "該歌曲暫時無法播放，請稍後重試或選擇其他歌曲",
        "offline": "網路連線已中斷，請檢查網路後重試",
        "playBlocked": "瀏覽器阻止了自動播放，請點擊播放按鈕",
        "lyricLoading": "歌詞載入中…",
        "lyricEmpty": "暫無歌詞",
        "unknownArtist": "未知歌手",
        "tracks": "{count} 首",
        "nowPlaying": "正在播放",
        "paused": "已暫停",
        "tapAgainToPause": "再點一次暫停",
        "tapAgainToPlay": "再點一次播放",
        "progress": "播放進度",
        "previous": "上一首",
        "next": "下一首",
        "play": "播放",
        "pause": "暫停",
        "close": "關閉"
      },
      "musicPage": {
        "chooseTitle": "音樂",
        "openPage": "音樂頁",
        "openPlayer": "只開啟播放器",
        "openWall": "前往音樂頁"
      },
      "blog": {
        "title": "部落格",
        "loading": "正在載入部落格文章",
        "detailLoading": "正在載入文章…",
        "subtitle": "Notes & Stories",
        "intro": "記錄設計、程式與生活裡的一些片段，隨便挑一篇讀讀。",
        "all": "全部",
        "readMore": "閱讀全文",
        "empty": "還沒有文章",
        "emptyHint": "稍後再來看看吧。",
        "notFound": "找不到這篇文章",
        "notFoundHint": "它可能被移動或刪除了。",
        "backToList": "返回文章列表",
        "readingTime": "{count} 分鐘閱讀",
        "posts": "{count} 篇文章",
        "prev": "上一篇",
        "next": "下一篇",
        "detailTitle": "文章",
        "commentsTitle": "評論",
        "commentsHint": "說說你的想法",
        "commentsLoading": "評論載入中…",
        "commentsError": "評論載入失敗，請稍後再試。",
        "searchPlaceholder": "搜尋文章…",
        "clearSearch": "清除搜尋",
        "searchEmpty": "找不到符合的文章",
        "searchMatchExcerpt": "摘要",
        "searchMatchCategory": "分類",
        "searchMatchTags": "標籤",
        "searchMatchBody": "正文",
        "licenseTitle": "版權許可",
        "licenseDesc": "可自由轉載與改編，需署名、非商業性使用，並以相同許可方式共享。",
        "origin": {
          "original": "原創",
          "repost": "轉載",
          "collected": "網路收集",
          "originalNote": "本文為作者原創內容。",
          "repostNote": "本文為轉載內容，版權歸原作者所有。",
          "collectedNote": "本文來自網路收集，僅供學習交流，版權歸原作者所有。",
          "source": "來源"
        },
        "subscribe": "訂閱"
      },
      "resources": {
        "visit": "瀏覽",
        "download": "下載",
        "detail": "查看資訊",
        "close": "關閉",
        "empty": "暫無資源，敬請期待",
        "noDescription": "暫無更多介紹",
        "meta": {
          "version": "版本",
          "updated": "更新",
          "size": "大小",
          "license": "授權",
          "platform": "平台"
        }
      },
      "gallery": {
        "notice": "示例圖片，替換為自己的作品後請在這裡寫版權說明。",
        "empty": "稿子整理中，敬請期待"
      },
      "codetime": {
        "title": "程式碼時間",
        "subtitle": "Code Time",
        "hours": "小時",
        "minutes": "分鐘",
        "loading": "正在取得程式碼時間…",
        "failed": "暫時無法取得程式碼時間",
        "note": "累計編程時長 · 資料來自 codetime.dev"
      },
      "signature": {
        "page": {
          "title": "簽名牆",
          "subtitle": "Signature Wall",
          "desc": "每一份手寫簽名都像紙片一樣輕輕漂浮。點擊卡片查看留言與提交時間。",
          "count": "共 {count} 份簽名",
          "backHome": "返回主頁",
          "loading": "正在載入簽名…",
          "loadFailed": "簽名載入失敗，請稍後重試",
          "retry": "重試",
          "empty": "還沒有簽名，點擊導覽列上的「去簽名」留下第一顆星吧",
          "loadMore": "載入更多",
          "loadingMore": "載入中…",
          "noMore": "已經到底了",
          "viewDetail": "查看詳情",
          "detailTitle": "簽名詳情",
          "submittedAt": "提交時間",
          "close": "關閉"
        },
        "studio": {
          "open": "去簽名",
          "title": "留下你的簽名",
          "subtitle": "Sign here",
          "close": "收起",
          "canvasAria": "手寫簽名畫板",
          "canvasHint": "請在此處手寫簽名",
          "undo": "復原",
          "clear": "清除",
          "messageLabel": "留言",
          "messagePlaceholder": "寫下一句話吧（最多 200 字）",
          "tokenLabel": "簽名令牌",
          "tokenPlaceholder": "請輸入站長提供的簽名令牌",
          "submit": "確認提交",
          "submitting": "提交中…",
          "tokenChecking": "正在驗證令牌…",
          "tokenValid": "令牌有效",
          "tokenUnlimited": "不限次數",
          "tokenRemaining": "剩餘可用次數：{count}",
          "tokenBoundCampaign": "綁定專案：{name}",
          "draftRestored": "已恢復上次未完成的草稿",
          "msgNeedSignature": "請先手寫簽名",
          "msgNeedMessage": "請填寫留言",
          "msgNeedToken": "請輸入簽名令牌",
          "msgMessageTooLong": "留言最多 {max} 字",
          "msgSignatureInvalid": "簽名格式不正確，請清除後重試",
          "msgSignatureTooLarge": "簽名內容過大，請清除後重試",
          "msgTokenInvalid": "簽名令牌無效，請檢查後重試",
          "msgTokenRevoked": "簽名令牌已停用",
          "msgTokenExpired": "簽名令牌已過期",
          "msgTokenUsedUp": "簽名令牌使用次數已用完",
          "msgSubmitSuccess": "簽名已提交，感謝留下足跡",
          "msgSubmitFailed": "提交失敗，請稍後重試",
          "successTitle": "簽名已提交",
          "successDesc": "感謝留下足跡，你的簽名已經出現在簽名牆上。",
          "rewardTag": "活動獎勵",
          "rewardLink": "前往領取",
          "rewardCopy": "複製兌換碼",
          "rewardCopied": "已複製",
          "rewardDone": "完成",
          "lotteryTitle": "活動抽獎",
          "lotteryPrize": "獎品：{prize}",
          "lotteryPrizes": "獎品：{list}",
          "lotteryNoWin": "未中獎機率：{percent}%",
          "lotteryWinnersLeft": "剩餘名額：{count}",
          "lotteryEndsAt": "截止時間：{time}",
          "lotteryEnded": "本次抽獎已結束",
          "lotteryDrawCountHint": "達到 {count} 人後自動開獎",
          "lotteryDrawTimeHint": "到截止時間後自動開獎",
          "lotteryPendingTitle": "已成功參與",
          "lotteryPendingDesc": "開獎結果將寄送至信箱 {email}",
          "lotteryCountdown": "請在 {time} 內填寫信箱，倒數結束視為放棄資格",
          "lotteryForfeit": "已超過 15 分鐘參與時限，視為放棄本次活動資格",
          "lotteryEmailLabel": "通知信箱",
          "lotteryEmailPlaceholder": "用於接收中獎結果郵件",
          "lotteryJoin": "參加抽獎",
          "lotteryJoining": "正在抽獎…",
          "lotteryWon": "恭喜中獎！",
          "lotteryLose": "未中獎",
          "lotteryMailSent": "抽獎結果已寄送至信箱 {email}",
          "lotteryMailFailed": "郵件未能送達（{error}）",
          "msgLotteryEmailRequired": "請填寫信箱",
          "msgLotteryEmailInvalid": "信箱格式不正確",
          "msgLotteryJoined": "該簽名已參加過抽獎",
          "msgLotteryEmailJoined": "該信箱已參加過抽獎，每人限一次",
          "msgLotteryUnavailable": "該活動未開啟抽獎",
          "msgLotteryEnded": "抽獎已結束",
          "msgLotteryForfeit": "已超過參與時限，活動資格已失效",
          "msgLotteryFailed": "抽獎失敗，請稍後重試"
        }
      },
      "friend": {
        "applyTitle": "友鏈申請",
        "applyDesc": "歡迎交換友鏈。填寫下方申請後由站長人工審核，通過後會顯示在友鏈中；填寫信箱可在審核結果出爐後收到郵件通知。",
        "applyAction": "前往聯絡",
        "applySubmit": "提交友鏈申請",
        "applyClose": "收起申請表單",
        "selfTitle": "本站友鏈資訊",
        "name": "站點名稱",
        "desc": "站點簡介",
        "avatar": "頭像位址",
        "link": "站點連結",
        "copy": "複製",
        "copied": "已複製",
        "formTitle": "站點名稱",
        "formTitlePlaceholder": "例如：我的小站",
        "formUrl": "站點連結",
        "formDesc": "站點簡介",
        "formDescPlaceholder": "一句話介紹你的站點",
        "formAvatar": "頭像位址（選填）",
        "formAvatarPlaceholder": "https://example.com/avatar.png",
        "formEmail": "聯絡信箱（選填）",
        "formEmailPlaceholder": "用於接收審核結果通知",
        "formMessage": "留言（選填）",
        "formMessagePlaceholder": "想對我說的話…",
        "formSubmit": "提交申請",
        "formSending": "提交中…",
        "formNote": "提交後需人工審核，填寫信箱會在出結果時收到郵件通知。",
        "formRequired": "請填寫站點名稱、站點連結與簡介",
        "formSuccess": "申請已提交，請耐心等待站長審核。",
        "formFailed": "提交失敗，請稍後重試",
        "msgExists": "該站點已在友鏈中",
        "msgPending": "該站點已提交過申請，請耐心等待審核"
      },
      "runner": {
        "score": "★ {collected} / {total}",
        "controls": "A / D 移動 · W / 空格 跳躍 · S 下蹲掉落 · Esc 退出",
        "win": "通關！",
        "winSub": "按 Esc 退出",
        "hintTitle": "彩蛋指令",
        "hintTip": "按順序輸入即可觸發，按錯會從頭開始"
      },
      "notfound": {
        "title": "404 頁面不存在",
        "subtitle": "迷失在網際網路的邊際",
        "back": "咔嚓！（返回首頁）"
      },
      "motion": {
        "short": "動效設定",
        "tip": "頁面滾動動畫可能造成卡頓，是否關閉內容滾動時的毛玻璃動效？",
        "keep": "保持開啟",
        "disable": "關閉動效",
        "toggle": "滾動動效",
        "on": "開",
        "off": "關"
      },
      "parallaxView": {
        "toggle": "欣賞視差",
        "on": "開",
        "off": "關"
      }
    },
    "zh": {
      "website": {
        "title": "我的小站 - 记录与分享",
        "name": "我的小站",
        "slogan": "记录代码、设计与生活里的一些片段",
        "copyright": "© {year} 你的名字"
      },
      "footer": {
        "aria": "页脚",
        "designCredit": "Designed & built with care · © {year} 你的名字"
      },
      "navbar": {
        "home": "主页",
        "about": "关于",
        "projects": "项目",
        "resources": "资源",
        "works": "作品",
        "community": "交流",
        "support": "支持",
        "donate": "打赏",
        "contact": "联系",
        "friend": "友链",
        "blog": "博客",
        "music": "音乐",
        "signatures": "签名墙",
        "friends": "朋友圈",
        "switchPage": "切换页面",
        "dashboard": "后台",
        "menu": {
          "inside": "站内",
          "outside": "站外"
        }
      },
      "title": {
        "organization": "所在组织",
        "organizationSub": "Organization",
        "activeProjects": "活跃项目",
        "activeProjectsSub": "Active-Projects",
        "aiProjects": "AI 项目",
        "aiProjectsSub": "AI-Projects",
        "contact": "联系",
        "contactSub": "Contact",
        "friend": "友链",
        "friendSub": "Friends",
        "music": "音乐",
        "musicSub": "Music",
        "signatures": "签名墙",
        "signaturesSub": "Signatures",
        "about": "关于我",
        "aboutSub": "About",
        "projects": "项目",
        "projectsSub": "Projects",
        "donate": "打赏",
        "donateSub": "Donate",
        "resources": "资源",
        "resourcesSub": "Resources",
        "posts": "最近文章",
        "gallery": "艺术作品",
        "boss": "插画集",
        "works": "作品",
        "worksSub": "Works",
        "community": "交流",
        "communitySub": "Community",
        "support": "支持",
        "supportSub": "Support"
      },
      "organization": {
        "officialWebsite": "官方网站"
      },
      "home": {
        "logo": "Logo",
        "artistRole": "画师",
        "aboutIntro": "从组织与项目，认识站点背后的故事",
        "donateIntro": "您的支持推动我们不断变好",
        "contactIntro": "即时通讯 · 社区 · 开源 · 视频 · 邮件",
        "friendIntro": "交换友链，一起分享有趣的内容"
      },
      "friends": {
        "title": "朋友圈",
        "subtitle": "来自友站 RSS 订阅的最新文章，自动抓取并聚合展示",
        "refresh": "刷新",
        "refreshing": "刷新中…",
        "loading": "正在加载朋友圈…",
        "updatedAt": "更新于 {time}",
        "allSources": "全部",
        "readMore": "阅读原文",
        "empty": "暂时没有可展示的文章",
        "emptySources": "还没有订阅任何 RSS，请先在后台添加订阅源",
        "loadFailed": "加载朋友圈失败，请稍后重试",
        "unnamedSource": "未命名订阅源",
        "wallIntro": "拖拽墙面浏览来自友站的最新文章，点击卡片可直达原文",
        "sourcesCount": "{count} 个订阅源",
        "itemsCount": "共 {count} 篇文章"
      },
      "projects": {
        "exampleOrgTitle": "示例组织",
        "exampleOrgContent": "这里介绍你所在的组织或团队，一两句话即可",
        "exampleOneTitle": "项目一",
        "exampleOneContent": "一句话介绍这个项目在做什么",
        "exampleTwoTitle": "项目二",
        "exampleTwoContent": "继续替换成自己的项目"
      },
      "custom": {
        "missing": "未找到自定义组件：{name}",
        "demoTitle": "自定义组件示例",
        "demoContent": "在 src/components/custom/ 新建 .vue 文件，即可在配置中通过组件名引用。"
      },
      "donate": {
        "title": "打赏",
        "subtitle": "您的支持推动我们不断变好",
        "thanks": "感谢你的支持，我会继续做出更好的作品。",
        "wechatQr": "微信收款码",
        "statsTotal": "全平台赞助统计",
        "statsSponsors": "赞助人数"
      },
      "music": {
        "playlist": "歌单",
        "loadingPlaylist": "正在加载歌单…",
        "loadingTrack": "正在加载歌曲…",
        "playlistError": "歌单加载失败，请稍后重试",
        "retry": "重试",
        "empty": "歌单中暂无歌曲",
        "retrying": "播放失败，正在重试（{current}/{total}）…",
        "playFailed": "该歌曲暂时无法播放，请稍后重试或选择其他歌曲",
        "offline": "网络连接已断开，请检查网络后重试",
        "playBlocked": "浏览器阻止了自动播放，请点击播放按钮",
        "lyricLoading": "歌词加载中…",
        "lyricEmpty": "暂无歌词",
        "unknownArtist": "未知歌手",
        "tracks": "{count} 首",
        "nowPlaying": "正在播放",
        "paused": "已暂停",
        "tapAgainToPause": "再点一次暂停",
        "tapAgainToPlay": "再点一次播放",
        "progress": "播放进度",
        "previous": "上一首",
        "next": "下一首",
        "play": "播放",
        "pause": "暂停",
        "close": "关闭"
      },
      "musicPage": {
        "chooseTitle": "音乐",
        "openPage": "音乐页",
        "openPlayer": "只打开播放器",
        "openWall": "前往音乐页"
      },
      "blog": {
        "title": "博客",
        "loading": "正在加载博客文章",
        "detailLoading": "正在加载文章…",
        "subtitle": "Notes & Stories",
        "intro": "记录设计、代码与生活里的一些片段，随便挑一篇读读。",
        "all": "全部",
        "readMore": "阅读全文",
        "empty": "还没有文章",
        "emptyHint": "稍后再来看看吧。",
        "notFound": "没有找到这篇文章",
        "notFoundHint": "它可能被移动或删除了。",
        "backToList": "返回文章列表",
        "readingTime": "{count} 分钟阅读",
        "posts": "{count} 篇文章",
        "prev": "上一篇",
        "next": "下一篇",
        "detailTitle": "文章",
        "commentsTitle": "评论",
        "commentsHint": "说说你的想法",
        "commentsLoading": "评论加载中…",
        "commentsError": "评论加载失败，请稍后再试。",
        "searchPlaceholder": "搜索文章…",
        "clearSearch": "清空搜索",
        "searchEmpty": "没有找到匹配的文章",
        "searchMatchExcerpt": "摘要",
        "searchMatchCategory": "分类",
        "searchMatchTags": "标签",
        "searchMatchBody": "正文",
        "licenseTitle": "版权许可",
        "licenseDesc": "可自由转载与改编，需署名、非商业性使用，并以相同许可方式共享。",
        "origin": {
          "original": "原创",
          "repost": "转载",
          "collected": "网络收集",
          "originalNote": "本文为作者原创内容。",
          "repostNote": "本文为转载内容，版权归原作者所有。",
          "collectedNote": "本文来自网络收集，仅供学习交流，版权归原作者所有。",
          "source": "来源"
        },
        "subscribe": "订阅"
      },
      "resources": {
        "visit": "访问",
        "download": "下载",
        "detail": "查看信息",
        "close": "关闭",
        "empty": "暂无资源，敬请期待",
        "noDescription": "暂无更多介绍",
        "meta": {
          "version": "版本",
          "updated": "更新",
          "size": "大小",
          "license": "许可",
          "platform": "平台"
        }
      },
      "gallery": {
        "notice": "示例图片，替换为自己的作品后请在这里写版权说明。",
        "empty": "稿子整理中，敬请期待"
      },
      "codetime": {
        "title": "代码时间",
        "subtitle": "Code Time",
        "hours": "小时",
        "minutes": "分钟",
        "loading": "正在获取代码时间…",
        "failed": "暂时无法获取代码时间",
        "note": "累计编程时长 · 数据来自 codetime.dev"
      },
      "signature": {
        "page": {
          "title": "签名墙",
          "subtitle": "Signature Wall",
          "desc": "每一份手写签名都像纸片一样轻轻漂浮。点击卡片查看留言与提交时间。",
          "count": "共 {count} 份签名",
          "backHome": "返回主页",
          "loading": "正在加载签名…",
          "loadFailed": "签名加载失败，请稍后重试",
          "retry": "重试",
          "empty": "还没有签名，点击导航栏上的「去签名」留下第一颗星吧",
          "loadMore": "加载更多",
          "loadingMore": "加载中…",
          "noMore": "已经到底了",
          "viewDetail": "查看详情",
          "detailTitle": "签名详情",
          "submittedAt": "提交时间",
          "close": "关闭"
        },
        "studio": {
          "open": "去签名",
          "title": "留下你的签名",
          "subtitle": "Sign here",
          "close": "收起",
          "canvasAria": "手写签名画板",
          "canvasHint": "请在此处手写签名",
          "undo": "撤销",
          "clear": "清除",
          "messageLabel": "留言",
          "messagePlaceholder": "写下一句话吧（最多 200 字）",
          "tokenLabel": "签名令牌",
          "tokenPlaceholder": "请输入网站主人提供的签名令牌",
          "submit": "确认提交",
          "submitting": "提交中…",
          "tokenChecking": "正在验证令牌…",
          "tokenValid": "令牌有效",
          "tokenUnlimited": "不限次数",
          "tokenRemaining": "剩余可用次数：{count}",
          "tokenBoundCampaign": "绑定项目：{name}",
          "draftRestored": "已恢复上次未完成的草稿",
          "msgNeedSignature": "请先手写签名",
          "msgNeedMessage": "请填写留言",
          "msgNeedToken": "请输入签名令牌",
          "msgMessageTooLong": "留言最多 {max} 字",
          "msgSignatureInvalid": "签名格式不正确，请清除后重试",
          "msgSignatureTooLarge": "签名内容过大，请清除后重试",
          "msgTokenInvalid": "签名令牌无效，请检查后重试",
          "msgTokenRevoked": "签名令牌已停用",
          "msgTokenExpired": "签名令牌已过期",
          "msgTokenUsedUp": "签名令牌使用次数已用完",
          "msgSubmitSuccess": "签名已提交，感谢留下足迹",
          "msgSubmitFailed": "提交失败，请稍后重试",
          "successTitle": "签名已提交",
          "successDesc": "感谢留下足迹，你的签名已经出现在签名墙上。",
          "rewardTag": "活动奖励",
          "rewardLink": "前往领取",
          "rewardCopy": "复制兑换码",
          "rewardCopied": "已复制",
          "rewardDone": "完成",
          "lotteryTitle": "活动抽奖",
          "lotteryPrize": "奖品：{prize}",
          "lotteryPrizes": "奖品：{list}",
          "lotteryNoWin": "未中奖概率：{percent}%",
          "lotteryWinnersLeft": "剩余名额：{count}",
          "lotteryEndsAt": "截止时间：{time}",
          "lotteryEnded": "本次抽奖已结束",
          "lotteryDrawCountHint": "达到 {count} 人后自动开奖",
          "lotteryDrawTimeHint": "到截止时间后自动开奖",
          "lotteryPendingTitle": "已成功参与",
          "lotteryPendingDesc": "开奖结果将通过邮件通知至 {email}",
          "lotteryCountdown": "请在 {time} 内填写邮箱，倒计时结束视为放弃资格",
          "lotteryForfeit": "已超过 15 分钟参与时限，视为放弃本次活动资格",
          "lotteryEmailLabel": "通知邮箱",
          "lotteryEmailPlaceholder": "用于接收中奖结果邮件",
          "lotteryJoin": "参加抽奖",
          "lotteryJoining": "正在抽奖…",
          "lotteryWon": "恭喜中奖！",
          "lotteryLose": "未中奖",
          "lotteryMailSent": "抽奖结果已发送至邮箱 {email}",
          "lotteryMailFailed": "邮件未能送达（{error}）",
          "msgLotteryEmailRequired": "请填写邮箱",
          "msgLotteryEmailInvalid": "邮箱格式不正确",
          "msgLotteryJoined": "该签名已参加过抽奖",
          "msgLotteryEmailJoined": "该邮箱已参加过抽奖，每人限一次",
          "msgLotteryUnavailable": "该活动未开启抽奖",
          "msgLotteryEnded": "抽奖已结束",
          "msgLotteryForfeit": "已超过参与时限，活动资格已失效",
          "msgLotteryFailed": "抽奖失败，请稍后重试"
        }
      },
      "friend": {
        "applyTitle": "友链申请",
        "applyDesc": "欢迎交换友链。填写下方申请后由站长人工审核，通过后会展示在友链中；填写邮箱可在审核结果出来后收到邮件通知。",
        "applyAction": "前往联系",
        "applySubmit": "提交友链申请",
        "applyClose": "收起申请表单",
        "selfTitle": "本站友链信息",
        "name": "站点名称",
        "desc": "站点简介",
        "avatar": "头像地址",
        "link": "站点链接",
        "copy": "复制",
        "copied": "已复制",
        "formTitle": "站点名称",
        "formTitlePlaceholder": "例如：我的小站",
        "formUrl": "站点链接",
        "formDesc": "站点简介",
        "formDescPlaceholder": "一句话介绍你的站点",
        "formAvatar": "头像地址（选填）",
        "formAvatarPlaceholder": "https://example.com/avatar.png",
        "formEmail": "联系邮箱（选填）",
        "formEmailPlaceholder": "用于接收审核结果通知",
        "formMessage": "留言（选填）",
        "formMessagePlaceholder": "想对我说的话…",
        "formSubmit": "提交申请",
        "formSending": "提交中…",
        "formNote": "提交后需人工审核，填写邮箱会在出结果时收到邮件通知。",
        "formRequired": "请填写站点名称、站点链接与简介",
        "formSuccess": "申请已提交，请耐心等待站长审核。",
        "formFailed": "提交失败，请稍后重试",
        "msgExists": "该站点已在友链中",
        "msgPending": "该站点已提交过申请，请耐心等待审核"
      },
      "runner": {
        "score": "★ {collected} / {total}",
        "controls": "A / D 移动 · W / 空格 跳跃 · S 下蹲掉落 · Esc 退出",
        "win": "通关！",
        "winSub": "按 Esc 退出",
        "hintTitle": "彩蛋指令",
        "hintTip": "按顺序输入即可触发，按错会从头开始"
      },
      "notfound": {
        "title": "404 页面不存在",
        "subtitle": "迷失在互联网的边缘",
        "back": "咔嚓！（返回主页）"
      },
      "motion": {
        "short": "动效设置",
        "tip": "页面滚动动画可能造成卡顿，是否关闭内容滚动时的毛玻璃动效？",
        "keep": "保持开启",
        "disable": "关闭动效",
        "toggle": "滚动动效",
        "on": "开",
        "off": "关"
      },
      "parallaxView": {
        "toggle": "欣赏视差",
        "on": "开",
        "off": "关"
      }
    }
  }
}
