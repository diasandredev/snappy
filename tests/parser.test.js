'use strict';

const assert = require('assert');
const Parser = require('../src/parser.js');
const Utils = require('../src/utils.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (err) {
    console.error('FAIL  ' + name);
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

// ---------------------------------------------------------------------------
// Parser fixtures (shapes mimic Instagram's web GraphQL / API responses)
// ---------------------------------------------------------------------------

const newFormatImagePost = {
  data: {
    xdt_api__v1__media__shortcode__web_info: {
      items: [
        {
          pk: '111',
          code: 'ABC123xyz',
          taken_at: 1700000000,
          media_type: 1,
          user: { pk: '7', username: 'alice' },
          caption: { text: 'hello' },
          image_versions2: {
            candidates: [
              { width: 640, height: 640, url: 'https://scontent.cdninstagram.com/v/small.jpg?x=1' },
              { width: 1080, height: 1350, url: 'https://scontent.cdninstagram.com/v/large.jpg?x=1' },
              { width: 750, height: 937, url: 'https://scontent.cdninstagram.com/v/mid.jpg?x=1' }
            ]
          },
          video_versions: []
        }
      ]
    }
  }
};

const newFormatVideoPost = {
  data: {
    xdt_api__v1__media__shortcode__web_info: {
      items: [
        {
          pk: '222',
          code: 'VID999abc',
          taken_at: 1700000100,
          media_type: 2,
          user: { username: 'bob' },
          image_versions2: {
            candidates: [{ width: 1080, height: 1920, url: 'https://scontent.cdninstagram.com/v/cover.jpg' }]
          },
          video_versions: [
            { width: 480, height: 854, url: 'https://scontent.cdninstagram.com/v/low.mp4', bandwidth: 500000 },
            { width: 1080, height: 1920, url: 'https://scontent.cdninstagram.com/v/high.mp4', bandwidth: 2000000 },
            { width: 720, height: 1280, url: 'https://scontent.cdninstagram.com/v/mid.mp4', bandwidth: 1000000 }
          ]
        }
      ]
    }
  }
};

const newFormatCarousel = {
  data: {
    xdt_api__v1__media__shortcode__web_info: {
      items: [
        {
          pk: '333',
          code: 'CAR777mix',
          taken_at: 1700000200,
          media_type: 8,
          user: { username: 'carol' },
          carousel_media_count: 3,
          carousel_media: [
            {
              pk: '3331',
              media_type: 1,
              image_versions2: { candidates: [{ width: 1080, height: 1080, url: 'https://scontent.cdninstagram.com/c/1.jpg' }] }
            },
            {
              pk: '3332',
              media_type: 2,
              image_versions2: { candidates: [{ width: 1080, height: 1080, url: 'https://scontent.cdninstagram.com/c/2cover.jpg' }] },
              video_versions: [{ width: 720, height: 720, url: 'https://scontent.cdninstagram.com/c/2.mp4' }]
            },
            {
              pk: '3333',
              media_type: 1,
              image_versions2: { candidates: [{ width: 1080, height: 1080, url: 'https://scontent.cdninstagram.com/c/3.jpg' }] }
            }
          ]
        }
      ]
    }
  }
};

const oldGraphqlSidecar = {
  data: {
    xdt_shortcode_media: {
      __typename: 'GraphSidecar',
      shortcode: 'OLD555car',
      taken_at_timestamp: 1690000000,
      owner: { username: 'dave' },
      display_url: 'https://scontent.cdninstagram.com/old/main.jpg',
      edge_sidecar_to_children: {
        edges: [
          {
            node: {
              __typename: 'GraphImage',
              display_url: 'https://scontent.cdninstagram.com/old/1.jpg',
              display_resources: [
                { src: 'https://scontent.cdninstagram.com/old/1small.jpg', config_width: 640, config_height: 640 },
                { src: 'https://scontent.cdninstagram.com/old/1big.jpg', config_width: 1080, config_height: 1080 }
              ]
            }
          },
          {
            node: {
              __typename: 'GraphVideo',
              is_video: true,
              display_url: 'https://scontent.cdninstagram.com/old/2cover.jpg',
              video_url: 'https://scontent.cdninstagram.com/old/2.mp4',
              dimensions: { width: 720, height: 1280 }
            }
          }
        ]
      }
    }
  }
};

// ---------------------------------------------------------------------------
// Tests: posts extraction
// ---------------------------------------------------------------------------

test('single image new format: picks largest candidate', () => {
  const posts = Parser.extractPosts(newFormatImagePost, { targetCode: 'ABC123xyz' });
  assert.strictEqual(posts.length, 1);
  const p = posts[0];
  assert.strictEqual(p.code, 'ABC123xyz');
  assert.strictEqual(p.username, 'alice');
  assert.strictEqual(p.takenAt, 1700000000);
  assert.strictEqual(p.caption, 'hello');
  assert.strictEqual(p.incomplete, false);
  assert.strictEqual(p.slides.length, 1);
  assert.strictEqual(p.slides[0].type, 'image');
  assert.strictEqual(p.slides[0].url, 'https://scontent.cdninstagram.com/v/large.jpg?x=1');
  assert.strictEqual(p.slides[0].width, 1080);
});

test('video new format: picks highest resolution video and skips cover image', () => {
  const posts = Parser.extractPosts(newFormatVideoPost);
  assert.strictEqual(posts.length, 1);
  const p = posts[0];
  assert.strictEqual(p.slides.length, 1);
  assert.strictEqual(p.slides[0].type, 'video');
  assert.strictEqual(p.slides[0].url, 'https://scontent.cdninstagram.com/v/high.mp4');
  assert.strictEqual(p.incomplete, false);
});

test('carousel mixed: expands children in order, inherits code/user/date', () => {
  const posts = Parser.extractPosts(newFormatCarousel, { targetCode: 'CAR777mix' });
  assert.strictEqual(posts.length, 1);
  const p = posts[0];
  assert.strictEqual(p.username, 'carol');
  assert.strictEqual(p.takenAt, 1700000200);
  assert.strictEqual(p.slides.length, 3);
  assert.deepStrictEqual(p.slides.map(s => s.type), ['image', 'video', 'image']);
  assert.deepStrictEqual(p.slides.map(s => s.url.split('/').pop()), ['1.jpg', '2.mp4', '3.jpg']);
  assert.strictEqual(p.incomplete, false);
});

test('thin profile video (no video_versions) flagged incomplete with no slides', () => {
  const thin = {
    data: {
      xdt_api__v1__feed__user_timeline_graphql_connection: {
        edges: [{
          node: {
            pk: '444', code: 'THINvid1', media_type: 2, user: { username: 'erin' },
            image_versions2: { candidates: [{ width: 640, height: 640, url: 'https://scontent.cdninstagram.com/t/cover.jpg' }] }
          }
        }]
      }
    }
  };
  const posts = Parser.extractPosts(thin);
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(posts[0].incomplete, true);
  assert.strictEqual(posts[0].slides.length, 0);
});

test('thin profile carousel flagged incomplete', () => {
  const thin = {
    items: [{
      pk: '555', code: 'THINcar1', media_type: 8, carousel_media_count: 4,
      user: { username: 'frank' },
      image_versions2: { candidates: [{ width: 640, height: 640, url: 'https://scontent.cdninstagram.com/t/carcover.jpg' }] }
    }]
  };
  const posts = Parser.extractPosts(thin);
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(posts[0].incomplete, true);
  assert.strictEqual(posts[0].slides.length, 0);
});

test('old graphql sidecar with display_resources + video_url', () => {
  const posts = Parser.extractPosts(oldGraphqlSidecar);
  assert.strictEqual(posts.length, 1);
  const p = posts[0];
  assert.strictEqual(p.code, 'OLD555car');
  assert.strictEqual(p.username, 'dave');
  assert.strictEqual(p.takenAt, 1690000000);
  assert.strictEqual(p.slides.length, 2);
  assert.strictEqual(p.slides[0].type, 'image');
  assert.strictEqual(p.slides[0].url, 'https://scontent.cdninstagram.com/old/1big.jpg');
  assert.strictEqual(p.slides[1].type, 'video');
  assert.strictEqual(p.slides[1].url, 'https://scontent.cdninstagram.com/old/2.mp4');
  assert.strictEqual(p.slides[1].width, 720);
});

test('targetCode filters out unrelated posts in the same response', () => {
  const mixed = {
    data: {
      xdt_api__v1__media__shortcode__web_info: {
        items: [
          { pk: '1', code: 'WANTED123', media_type: 1, user: { username: 'u1' }, image_versions2: { candidates: [{ width: 1080, height: 1080, url: 'https://cdninstagram.com/w.jpg' }] } },
          { pk: '2', code: 'RELATED99', media_type: 1, user: { username: 'u2' }, image_versions2: { candidates: [{ width: 1080, height: 1080, url: 'https://cdninstagram.com/r.jpg' }] } }
        ]
      }
    }
  };
  const only = Parser.extractPosts(mixed, { targetCode: 'WANTED123' });
  assert.strictEqual(only.length, 1);
  assert.strictEqual(only[0].code, 'WANTED123');
  const all = Parser.extractPosts(mixed);
  assert.strictEqual(all.length, 2);
  assert.deepStrictEqual(all.map(p => p.code), ['WANTED123', 'RELATED99']);
});

test('profile feed response with many posts preserves order and merges duplicates', () => {
  const feed = {
    data: {
      xdt_api__v1__feed__user_timeline_graphql_connection: {
        edges: [
          { node: { pk: '1', code: 'POST_ONE1', media_type: 1, user: { username: 'a' }, image_versions2: { candidates: [{ width: 640, height: 640, url: 'https://cdninstagram.com/1s.jpg' }] } } },
          { node: { pk: '2', code: 'POST_TWO2', media_type: 2, user: { username: 'a' }, image_versions2: { candidates: [{ width: 1080, height: 1080, url: 'https://cdninstagram.com/2cover.jpg' }] } } },
          { node: { pk: '3', code: 'POST_THR3', media_type: 1, user: { username: 'a' }, image_versions2: { candidates: [{ width: 1080, height: 1080, url: 'https://cdninstagram.com/3.jpg' }] } } }
        ]
      }
    }
  };
  const posts = Parser.extractPosts(feed);
  assert.deepStrictEqual(posts.map(p => p.code), ['POST_ONE1', 'POST_TWO2', 'POST_THR3']);
  assert.strictEqual(posts[1].incomplete, true);

  const merged = Parser.mergePost(posts[0], { ...posts[0], incomplete: false, slides: [{ type: 'image', url: 'https://cdninstagram.com/1big.jpg', width: 1080, height: 1080, id: null }] });
  assert.strictEqual(merged.slides[0].url, 'https://cdninstagram.com/1big.jpg');
  assert.strictEqual(merged.incomplete, false);
  const completed = Parser.mergePost(posts[1], { ...posts[1], incomplete: false, slides: [{ type: 'video', url: 'https://cdninstagram.com/2.mp4', width: 1080, height: 1920, id: null }] });
  assert.strictEqual(completed.incomplete, false);
  assert.strictEqual(completed.slides[0].type, 'video');
});

test('walking unrelated objects with a "code" string does not break extraction', () => {
  const wrapped = {
    code: 'ok',
    payload: {
      code: 'NOT_A_POST',
      data: {
        xdt_api__v1__media__shortcode__web_info: {
          items: [{ pk: '9', code: 'FOUND123x', media_type: 1, user: { username: 'z' }, image_versions2: { candidates: [{ width: 1080, height: 1080, url: 'https://cdninstagram.com/f.jpg' }] } }]
        }
      }
    }
  };
  const posts = Parser.extractPosts(wrapped, { targetCode: 'FOUND123x' });
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(posts[0].code, 'FOUND123x');
});

// ---------------------------------------------------------------------------
// Tests: stories
// ---------------------------------------------------------------------------

test('story bundle from reels_media response', () => {
  const resp = {
    data: {
      xdt_api__v1__feed__reels_media: {
        reels_media: [{
          id: 'highlight:987654',
          user: { username: 'alice' },
          items: [
            { pk: 's1', media_type: 1, taken_at: 1700000000, image_versions2: { candidates: [{ width: 1080, height: 1920, url: 'https://cdninstagram.com/story1.jpg' }] } },
            { pk: 's2', media_type: 2, taken_at: 1700000001, video_versions: [{ width: 720, height: 1280, url: 'https://cdninstagram.com/story2.mp4' }] }
          ]
        }]
      }
    }
  };
  const bundles = Parser.extractStoryBundles(resp);
  assert.strictEqual(bundles.length, 1);
  assert.strictEqual(bundles[0].id, 'highlight:987654');
  assert.strictEqual(bundles[0].username, 'alice');
  assert.strictEqual(bundles[0].slides.length, 2);
  assert.deepStrictEqual(bundles[0].slides.map(s => s.type), ['image', 'video']);
  assert.strictEqual(bundles[0].slides[0].id, 's1');
  assert.strictEqual(bundles[0].slides[1].id, 's2');
  assert.strictEqual(bundles[0].slides[0].takenAt, 1700000000);
});

test('extractSlide picks best story video and keeps numeric pk as id', () => {
  const res = Parser.extractSlide({
    pk: '4053477486045288436',
    media_type: 2,
    taken_at: 1700000123,
    user: { username: 'marcelamorgon' },
    image_versions2: { candidates: [{ width: 1080, height: 1920, url: 'https://cdninstagram.com/cover.jpg' }] },
    video_versions: [
      { width: 480, height: 854, url: 'https://cdninstagram.com/low.mp4', bandwidth: 400000 },
      { width: 1080, height: 1920, url: 'https://cdninstagram.com/high.mp4', bandwidth: 2000000 }
    ]
  });
  assert.ok(res.slide);
  assert.strictEqual(res.slide.type, 'video');
  assert.strictEqual(res.slide.url, 'https://cdninstagram.com/high.mp4');
  assert.strictEqual(res.slide.id, '4053477486045288436');
  assert.strictEqual(res.slide.width, 1080);
  assert.strictEqual(res.slide.height, 1920);
  assert.strictEqual(res.slide.takenAt, 1700000123);
});

test('profile post list is NOT mistaken for a story bundle', () => {
  const feed = {
    data: {
      xdt_api__v1__feed__user_timeline_graphql_connection: {
        items: [
          { code: 'AAA111', media_type: 1, image_versions2: { candidates: [{ width: 640, height: 640, url: 'https://cdninstagram.com/a.jpg' }] } }
        ]
      }
    }
  };
  assert.strictEqual(Parser.extractStoryBundles(feed).length, 0);
  const webInfo = newFormatImagePost;
  assert.strictEqual(Parser.extractStoryBundles(webInfo).length, 0);
});

// ---------------------------------------------------------------------------
// Tests: HTML parsing
// ---------------------------------------------------------------------------

test('extractFromHtml parses JSON script and prefers requested post', () => {
  const json = JSON.stringify(newFormatCarousel);
  const html = `<!doctype html><html><head>
    <meta property="og:image" content="https://cdninstagram.com/og.jpg?x=1&amp;y=2">
    </head><body>
    <script type="application/json" data-sri>${json}</script>
    </body></html>`;
  const res = Parser.extractFromHtml(html, { shortcode: 'CAR777mix' });
  assert.strictEqual(res.posts.length, 1);
  assert.strictEqual(res.posts[0].slides.length, 3);
  assert.strictEqual(res.posts[0].username, 'carol');
});

test('extractFromHtml meta fallback og:video (entity-decoded URL)', () => {
  const html = `<html><head>
    <meta content="https://scontent.cdninstagram.com/v/clip.mp4?x=1&amp;y=2" property="og:video">
    <meta property="og:video:width" content="720">
    <meta property="og:video:height" content="1280">
    <meta property="og:image" content="https://scontent.cdninstagram.com/v/thumb.jpg">
  </head></html>`;
  const res = Parser.extractFromHtml(html, { shortcode: 'METAvid1' });
  assert.strictEqual(res.posts.length, 1);
  assert.strictEqual(res.posts[0].code, 'METAvid1');
  assert.strictEqual(res.posts[0].slides.length, 1);
  assert.strictEqual(res.posts[0].slides[0].type, 'video');
  assert.strictEqual(res.posts[0].slides[0].url, 'https://scontent.cdninstagram.com/v/clip.mp4?x=1&y=2');
  assert.strictEqual(res.posts[0].slides[0].width, 720);
});

test('extractFromHtml meta fallback og:image', () => {
  const html = `<html><head><meta property="og:image" content="https://scontent.cdninstagram.com/v/pic.jpg?z=9"></head></html>`;
  const res = Parser.extractFromHtml(html, { shortcode: 'METAimg2' });
  assert.strictEqual(res.posts.length, 1);
  assert.strictEqual(res.posts[0].slides[0].type, 'image');
  assert.strictEqual(res.posts[0].slides[0].url, 'https://scontent.cdninstagram.com/v/pic.jpg?z=9');
});

test('extractFromHtml inline assignment (window.__additionalDataLoaded style)', () => {
  const payload = JSON.stringify({ shortcode_media: oldGraphqlSidecar.data.xdt_shortcode_media });
  const html = `<html><body><script>window.__additionalDataLoaded('extra', ${payload});</script></body></html>`;
  const res = Parser.extractFromHtml(html, { shortcode: 'OLD555car' });
  assert.strictEqual(res.posts.length, 1);
  assert.strictEqual(res.posts[0].slides.length, 2);
  assert.strictEqual(res.posts[0].slides[1].type, 'video');
});

// ---------------------------------------------------------------------------
// Tests: utils
// ---------------------------------------------------------------------------

test('sanitizeSegment strips invalid chars/traversal and reserved Windows names', () => {
  assert.strictEqual(Utils.sanitizeSegment('a/b\\c:d*e?f"g<h>i|j'), 'a_b_c_d_e_f_g_h_i_j');
  assert.strictEqual(Utils.sanitizeSegment('..'), 'sem_nome');
  assert.strictEqual(Utils.sanitizeSegment('CON'), '_CON');
  assert.strictEqual(Utils.sanitizeSegment('  name.  '), 'name');
});

test('buildDownloadPath organizes folders and expands template', () => {
  const post = { code: 'CODE123', username: 'alice', takenAt: 1700000000 };
  const slide = { type: 'image', url: 'https://scontent.cdninstagram.com/v/pic.jpg?x=1' };
  const base = Utils.buildDownloadPath({
    settings: { rootFolder: 'Backup/IG', byUser: true, byDate: false, byType: false, template: '{shortcode}_{index}' },
    post, slide, index: 0
  });
  const parts = Utils.formatDateParts(1700000000);
  assert.strictEqual(base, 'Backup/IG/alice/CODE123_1.jpg');

  const full = Utils.buildDownloadPath({
    settings: { rootFolder: 'Instagram', byUser: true, byDate: true, byType: true, template: '{username}_{shortcode}_{date}_{type}_{index}.{ext}' },
    post: { ...post, takenAt: 1700000000 }, slide: { type: 'video', url: 'https://cdninstagram.com/v/clip.MP4?token=abc' }, index: 2
  });
  assert.strictEqual(full, `Instagram/alice/${parts.month}/videos/alice_CODE123_${parts.date}_video_3.mp4`);

  const weirdUser = Utils.buildDownloadPath({
    settings: { rootFolder: '../../etc', byUser: true, byDate: false, byType: false, template: '{shortcode}_{index}' },
    post: { code: '../evil', username: '..', takenAt: null }, slide, index: 0
  });
  assert.ok(!weirdUser.includes('..'), 'path must not contain traversal: ' + weirdUser);
  assert.ok(weirdUser.startsWith('etc/') === false);
});

test('default template uses username_date_time and adds index only for multi-slide posts', () => {
  const post = { code: 'DYNjAU2kfhj', username: 'alice', takenAt: 1700000000 };
  const videoSlide = { type: 'video', url: 'https://cdninstagram.com/v/clip.mp4?x=1' };
  const parts = Utils.formatDateParts(1700000000);
  const single = Utils.buildDownloadPath({
    settings: { rootFolder: 'Instagram', byUser: true, byDate: false, byType: false },
    post, slide: videoSlide, index: 0, total: 1
  });
  assert.strictEqual(single, `Instagram/alice/alice_${parts.date}_${parts.time}.mp4`);

  const multiFirst = Utils.buildDownloadPath({
    settings: { rootFolder: 'Instagram', byUser: true, byDate: false, byType: false },
    post, slide: { type: 'image', url: 'https://cdninstagram.com/pic.jpg' }, index: 0, total: 2
  });
  const multiSecond = Utils.buildDownloadPath({
    settings: { rootFolder: 'Instagram', byUser: true, byDate: false, byType: false },
    post, slide: { type: 'image', url: 'https://cdninstagram.com/pic2.jpg' }, index: 1, total: 2
  });
  assert.strictEqual(multiFirst, `Instagram/alice/alice_${parts.date}_${parts.time}_1.jpg`);
  assert.strictEqual(multiSecond, `Instagram/alice/alice_${parts.date}_${parts.time}_2.jpg`);

  assert.strictEqual(Utils.normalizeSettings(null).template, Utils.DEFAULT_SETTINGS.template);
  assert.strictEqual(Utils.normalizeSettings({ template: '{shortcode}_{index}' }).template, Utils.DEFAULT_SETTINGS.template);
});

test('parser-main.js stays in sync with parser.js', () => {
  const fs = require('fs');
  const path = require('path');
  const a = fs.readFileSync(path.join(__dirname, '..', 'src', 'parser.js'), 'utf8');
  const b = fs.readFileSync(path.join(__dirname, '..', 'src', 'parser-main.js'), 'utf8');
  assert.strictEqual(a, b, 'src/parser-main.js deve ser uma cópia idêntica de src/parser.js');
});

console.log('\n' + passed + ' test(s) passed' + (process.exitCode ? ' (with failures)' : ''));
