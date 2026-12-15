/**
 * Support contact + Terms of Use / Community Guidelines shown in the app
 * (/terms) and accepted on sign-up. Both app stores require, for apps with
 * user-generated content: terms with zero tolerance for objectionable content
 * and abusive users, a way to report and block, and a published contact.
 *
 * This text is a starting point written for GamerCred — have it reviewed
 * before launch. Bump TERMS_VERSION whenever the meaning changes: everyone is
 * asked to accept the new version on their next visit.
 */
export const SUPPORT_EMAIL = 'jjlabber16@gmail.com';

export const TERMS_VERSION = '2026-11-10';

/** Effective date of the Privacy Policy (shown on /privacy). */
export const PRIVACY_VERSION = '2026-12-14';

/** How quickly reports are reviewed (Apple expects action within 24 hours). */
export const REPORT_RESPONSE_HOURS = 24;

export type LegalSection = { title: string; paragraphs: readonly string[] };

export const TERMS_SECTIONS: readonly LegalSection[] = [
  {
    title: 'The short version',
    paragraphs: [
      'GamerCred is a community for rating, reviewing and listing video games. Be respectful. There is zero tolerance for objectionable content or abusive users: content that breaks these rules is removed, and accounts that post it can be removed without warning.',
    ],
  },
  {
    title: 'Community Guidelines',
    paragraphs: [
      'Don’t post anything that is hateful or harassing: no slurs, threats, bullying, or attacks on anyone for their race, ethnicity, religion, gender, sexuality, disability or similar.',
      'No sexual content, graphic violence, content that promotes self-harm, or anything illegal.',
      'No spam, scams, advertising, or impersonating another person.',
      'Mark or avoid major story spoilers in reviews where you can.',
      'Your username, profile picture, reviews, ratings, lists and other public activity must follow these rules too.',
    ],
  },
  {
    title: 'Reporting and blocking',
    paragraphs: [
      'You can report any review, list, rating or player with the Report option. Reports go to the GamerCred team, who review them within 24 hours and remove content or accounts that break these rules.',
      'You can block any player from their profile. Blocking removes any friendship between you, stops friend requests, and hides each of you (profile, reviews, ratings, lists and activity) from the other. You can unblock from Settings.',
      `You can also email ${SUPPORT_EMAIL} about anything on GamerCred.`,
    ],
  },
  {
    title: 'Your content',
    paragraphs: [
      'You keep ownership of what you post. By posting public content you allow GamerCred to display it in the app to other users.',
      'Ratings, published reviews, public lists and your profile are visible to other users. Drafts and private lists are only visible to you.',
      'Profile pictures are checked automatically (using Google Cloud Vision) before other players can see them. Pictures the check isn’t sure about are reviewed by the GamerCred team.',
    ],
  },
  {
    title: 'Your account',
    paragraphs: [
      'You must be old enough to use online services where you live (at least 13).',
      'Sign-in, sign-up and guest sessions may include an automatic “are you human?” check (Cloudflare Turnstile) to keep bots out.',
      'You can delete your account at any time in Settings → Delete Account. This permanently deletes your profile and everything you posted. If you can’t use the app, see the account deletion page or email us.',
      'We may suspend or remove accounts that break these terms.',
    ],
  },
  {
    title: 'Game information',
    paragraphs: [
      'Game details come from IGDB and RAWG. GamerCred isn’t affiliated with the games, studios or platforms shown; their names and artwork belong to their owners.',
      'GamerCred is built with open-source software; see Settings → About → Open-source licenses.',
    ],
  },
  {
    title: 'Changes and contact',
    paragraphs: [
      'How we handle your data is described in the Privacy Policy (Settings → About).',
      'If these terms change in a meaningful way, you’ll be asked to accept the new version in the app.',
      `Questions or problems: ${SUPPORT_EMAIL}.`,
    ],
  },
];

/**
 * Privacy Policy (public at /privacy; Google Play needs its URL). Keep it true:
 * update it whenever the app collects something new or adds a service
 * provider, and bump PRIVACY_VERSION. Have it reviewed before launch.
 */
export const PRIVACY_SECTIONS: readonly LegalSection[] = [
  {
    title: 'The short version',
    paragraphs: [
      'GamerCred collects what it needs to run your account and show what you choose to share. Today there are no ads, no tracking across other apps or sites and no analytics. We never sell your personal data. If we add ads, a Premium subscription or affiliate links later to keep GamerCred running, they\'ll follow the rules in “Ads, store links and your data” below, and we\'ll tell you in the app before they start. Your GamerCred activity is never used for advertising.',
    ],
  },
  {
    title: 'What we collect',
    paragraphs: [
      'Account: your email address, password (stored only as a secure hash by our database provider), username and display name. If you sign in with Google, we receive your email address from Google.',
      'What you add: your profile picture, ratings and your rating history (every score you\'ve given a game, with the date), reviews and drafts, comments, likes, lists, backlog, your Library (games you own, with platform and format), Rate Rush play (your rounds, the games you marked Didn\'t play, your Guess the Crowd guesses, challenges and community games you send or get, rounds you share, community games you post with their captions, the badges you earn, scores you give in practice mode, your Higher or Lower runs, Guess the Friend and Year Guess guesses, your quiz and Awards Night rounds and answers, and your Tier Drop boards), Now Playing and the games you drop (with the reason and how far you got, if you say), replays, favourites, platforms and PC specs, friends, blocks, reports you make, and your settings (theme, rating scale, privacy).',
      'Safety and security: when you accepted the terms, counters that limit how often actions can be repeated, and records of moderation decisions.',
      'We don’t collect your location, contacts, or device advertising ID.',
    ],
  },
  {
    title: 'What other players can see',
    paragraphs: [
      'Your username, display name, profile picture, ratings, published reviews, comments, public lists and activity are visible to other signed-in players (and guests), except players you block or who block you. Your Now Playing (and the games you\'ve dropped, which are seen the same way) and backlog follow your choices in Settings → Privacy. Your Library is private unless you make it public (Settings → Privacy, or the Library page). Drafts, private lists, blocks, reports, your Rate Rush rounds, skipped games and guesses, and your email address are never shown to other players. Ratings you give in Rate Rush are ordinary ratings and public like the rest, unless you turn on practice mode (Settings → Rate Rush): practice scores aren\'t saved as ratings and only show in Rate Rush, to a friend you played a challenge with and in the results of a community game you played. In Rate Rush, your friends see your Guess the Crowd and Tier Drop Daily totals for the day (never your guesses or tier lists), a challenge is seen by the two of you, and a round you choose to share shows in your friends\' feeds (how many games you rated and their covers, never single scores). Your rating history is private unless you share it with friends or everyone (Settings → Privacy). Your Higher or Lower best scores show to your friends; your Guess the Friend and Year Guess guesses are only yours, and a friend never sees what you guessed about them. Players whose ratings are close to yours may see you as a taste twin (your name, picture and how closely you match); turn this off in Settings → Privacy. Anyone who can see one of your lists can play it in Rate Rush: its results show everyone\'s totals (how many played, the average score), name only the list\'s creator and the player\'s own friends, and count everyone else without naming them. A community game you post (with its caption) shows in the Community and Friends feeds until you take it down or make the list private, and a game you send waits for the friends you picked. Rate Rush badges show on your profile.',
      'Likes on reviews and comments are private: only the writer sees how many they got.',
    ],
  },
  {
    title: 'How we use your data',
    paragraphs: [
      'We use your data to run GamerCred: your account, the features you use, what other players can see (as described above), keeping the community safe, and fixing problems.',
      'Some features combine many players\' activity into totals, such as crowd scores, Trending and Rate Rush results. These show combined numbers, not what any one player did, except where this policy says otherwise.',
    ],
  },
  {
    title: 'Ads, store links and your data',
    paragraphs: [
      'There are no ads on GamerCred today. To help pay for running it, we may later add some of the following. Before any of it starts, we\'ll update this policy and tell you in the app.',
      'Ads: standard Google ads (Google AdSense on the web, Google AdMob in the apps), always labelled. Google may use cookies or your device\'s advertising ID to choose them, but only with your permission where the law requires it; without it, you\'ll see ads that aren\'t personalised. Players under 18 only get ads that aren\'t personalised. Ads and payments never change rankings, scores, Trending, smart lists or the order of your feeds, and there will never be pop-up or autoplaying ads.',
      'Your GamerCred activity stays out of advertising: we never give advertisers or Google your ratings, reviews, Backlog, Library or anything else you add, and we never use it to choose ads for you.',
      'Premium: an optional subscription may remove ads and add extras, such as more of your own stats. In the apps it would be paid through the App Store or Google Play; on the web, through a payment provider. We\'d receive confirmation of your subscription, never your full card details. Everything that\'s free today stays free.',
      'Store links: game pages may list where to buy a game. Some links may include affiliate codes that earn GamerCred a small commission; we\'ll say so where they appear. Following a link takes you to the store\'s own site, under its own privacy policy.',
      'We will never sell your personal data.',
    ],
  },
  {
    title: 'Service providers',
    paragraphs: [
      'Supabase hosts our database, sign-in and server functions, which store and process the data above.',
      'Google Cloud Vision checks profile pictures for unsafe content before other players can see them. Only the picture is sent.',
      'Cloudflare Turnstile runs the “are you human?” check at sign-in, sign-up and guest sessions. It reads technical signals from your browser or device to tell people from bots.',
      'Resend sends account emails, such as sign-up confirmation and password reset. It receives your email address and the email’s content.',
      'Google, if you choose Sign in with Google.',
      'Game information comes from IGDB and RAWG through our server; your personal data is never sent to them.',
    ],
  },
  {
    title: 'On your device',
    paragraphs: [
      'Your sign-in session is kept in your device’s secure storage. Your theme and saved game details (titles and covers, so pages load quickly) are kept in the app’s local storage. Signing out ends the session.',
    ],
  },
  {
    title: 'Keeping and deleting your data',
    paragraphs: [
      'We keep your data while you have an account. Delete your account at any time in Settings → Delete Account (or on the account deletion page): your profile and everything you posted are deleted permanently.',
      'Reports and moderation records are kept for safety after an account is deleted; reports you made no longer show who made them.',
    ],
  },
  {
    title: 'Your rights',
    paragraphs: [
      'You can see and change most of your data in the app. To ask for a copy of your data, a correction, or deletion, email us. Depending on where you live, you may have further rights, including complaining to your data protection authority.',
      'GamerCred is not meant for children under 13, and we don’t knowingly collect their data.',
    ],
  },
  {
    title: 'Changes and contact',
    paragraphs: [
      'If this policy changes in a meaningful way, we’ll tell you in the app.',
      `Questions or requests: ${SUPPORT_EMAIL}.`,
    ],
  },
];
