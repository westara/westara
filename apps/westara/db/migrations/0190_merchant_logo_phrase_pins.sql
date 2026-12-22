-- Seed the former coded logo phrases as pins.
-- A pin matches that whole phrase in a booking. A reject is left alone.
-- The hash is sha256(phrase || '|'), the same key as a no-country ask.

INSERT INTO merchant_logo_names (label_hash, status, domain, label, hit_count, verdict)
VALUES
  ('6cab61ea14d9d4c99d790920b8c2b1021292bc1600ddcb40ec0934f986d69f27', 'ready', 'bahn.de', 'deutsche bahn', 0, 'pinned'),
  ('8c93fddf803547f22f05ac086d99bb4d00a220002f12e5fcff223e2235c2b5a4', 'ready', 'bahn.de', 'db fernverkehr', 0, 'pinned'),
  ('24cdec5faf3a033e8332f2a5da7d939593589316d547c03cf7291faea4923b14', 'ready', 'bahn.de', 'db vertrieb', 0, 'pinned'),
  ('a78e287bdab7e8d93d4c9096a666ac5756c0a59ee1be46039c868c9bd75b101f', 'ready', 'deutschepost.de', 'deutsche post', 0, 'pinned'),
  ('44eca55a8ab394bab665179c47dedba3da20faa5c154833dbd4581ba8b4ae47e', 'ready', 'dm.de', 'dm drogerie', 0, 'pinned'),
  ('fc97248f48a17c7a6d16ff6fe3c73423140a8d3f4b120c3eea507f0f16cbcbf8', 'ready', 'dm.de', 'dm markt', 0, 'pinned'),
  ('e0aefd1d77f1f35efc94561acc6cdcddfe55c991ce937fbe0ede34d0609b2053', 'ready', 'dm.de', 'dm fil', 0, 'pinned'),
  ('7c0355ae8917e998accc23559b46166f24a5afdbc527db51d89f597b6b620c19', 'ready', 'mediamarkt.de', 'media markt', 0, 'pinned'),
  ('3dc19d733b1a0d9260444521588827e72e9d8d63da7be91e1423a83951154115', 'ready', 'mediamarkt.de', 'mediamarkt', 0, 'pinned'),
  ('7d543a72fea720d803ec131776c12083f78acdd96b9abf9639cf362c12fd3675', 'ready', 'burgerking.de', 'burger king', 0, 'pinned'),
  ('bee7aa2c2ea5d49025fe9b7f16e8637993a3b2589e0a065336f8702ed4d55f44', 'ready', 'mcdonalds.com', 'mcdonalds', 0, 'pinned'),
  ('800d20b8ef5659a39605798f5634e9e7b2785b76b0ceade57f4173d078c61fa0', 'ready', 'mcdonalds.com', 'mcdonald', 0, 'pinned'),
  ('e8dc541410c15827a3f92fa0f7a5eb5dd7a41450cfc65aea96ba824c72976f78', 'ready', 'rossmann.de', 'rossmann', 0, 'pinned'),
  ('dc0867dd9800b5e77307a55d8c78d5b9a49dc4d9db7cb794150d34088754486d', 'ready', 'kaufland.de', 'kaufland', 0, 'pinned'),
  ('ab8d49960bfe1e3d3e3391e52cdda60d6d9e39b2c26bda562e750a7dab7faee8', 'ready', 'lieferando.de', 'lieferando', 0, 'pinned'),
  ('6f67d6b72e151cdf129dcc308cd76f84e9925178e4f1b4ae7eb480a74faea63d', 'ready', 'starbucks.com', 'starbucks', 0, 'pinned'),
  ('69402a1895bd81e6c1218d63e9e0ebbe44107dc0433ddf0c1a1daaba354893fa', 'ready', 'decathlon.de', 'decathlon', 0, 'pinned'),
  ('d56a35a770381b26012fd372f368f09f6a1beb33cdb28f1d62d1051d6183a6f5', 'ready', 'worldvision.de', 'world vision', 0, 'pinned'),
  ('cb56c578ddb09f0150b01c2b89495762d5378954cd9ff0028cec9aa145a2a255', 'ready', 'vodafone.de', 'vodafone', 0, 'pinned'),
  ('ca025e672c9a80f467b6f24b552b930a2faa6d718abd50178ee7049294867b0f', 'ready', 'telekom.de', 'telekom', 0, 'pinned'),
  ('087aa1cce0687e34a403cbba084712fed8483e0dd2d5fbd31d61456fd62fb3d3', 'ready', 'zalando.de', 'zalando', 0, 'pinned'),
  ('55e32fe067b6453615c1320936a8eb14113cfcbd0fd55adcc094d21e612b5efc', 'ready', 'netflix.com', 'netflix', 0, 'pinned'),
  ('3775dd7bb0465b325f3c67f86dae02e02dc02fde0efda7a728b62d098a4adecb', 'ready', 'spotify.com', 'spotify', 0, 'pinned'),
  ('103b57db338336fdd3197e51dc3d14eeb01f8db330026666a1c47587fcb35884', 'ready', 'adidas.de', 'adidas', 0, 'pinned'),
  ('578d79d3acff570824c47cf76fb52c4b2e11e7f5f4a6293a99e811caaa6922e4', 'ready', 'saturn.de', 'saturn', 0, 'pinned'),
  ('bfe29c61e54e187a9410745a4aaf5a801ae338a833bb5de5960fe7f0b339ff6b', 'ready', 'amazon.de', 'amazon', 0, 'pinned'),
  ('a900ffad844cf0521653c6c12fcac52ba8efd43c557879ee35668e6ce45cfd92', 'ready', 'edeka.de', 'edeka', 0, 'pinned'),
  ('f412d11332cbfd88bea15a57256165d5e1396de1da41c0dc110ca72fec2dca96', 'ready', 'penny.de', 'penny', 0, 'pinned'),
  ('6062c9115b69542cd0d63737e155e8d8d45ada45eca3ec2d790e280a430a0022', 'ready', 'netto-online.de', 'netto', 0, 'pinned'),
  ('e30a1699623757436b87917440cf1e8bc7513ab78ec74d95db34e5ed18e7b0aa', 'ready', 'shell.de', 'shell', 0, 'pinned'),
  ('424e074d015e5fb659d134cf268bd6f6053e0135f5b94c463a1fe914909dd641', 'ready', 'apple.com', 'apple', 0, 'pinned'),
  ('2cd31df8cbb4d5547fd997d5b34291af3a0e98c764971cf69958f5c0b04fac51', 'ready', 'apple.com', 'itunes', 0, 'pinned'),
  ('f6728434accfce0739a37280bf4a6bf958ef36578195e61ba1f06038a0ccace8', 'ready', 'rewe.de', 'rewe', 0, 'pinned'),
  ('4cf76293f20dea4e963320d97a20fe209ac18159b3d1226d919ad5686fc90c91', 'ready', 'billa.at', 'billa', 0, 'pinned'),
  ('2c09b14d22adaf4954332760f32c5710120fb1db55f7e83e5eb016ea3f7ad9f0', 'ready', 'hofer.at', 'hofer', 0, 'pinned'),
  ('e50c48020146bc315a4e139b8a77d839e5f128df568187e8acbcac25bacde71e', 'ready', 'tegut.de', 'tegut', 0, 'pinned'),
  ('167a095035ee1ce4eba7acc7ac921a56b6c8f56dc7a680435ffae155c180ae59', 'ready', 'aldi.de', 'aldi', 0, 'pinned'),
  ('6ee01968a1a8f0f8cab320b7617781323beb2b8ef6123c492512a3ae3480e114', 'ready', 'lidl.de', 'lidl', 0, 'pinned'),
  ('b6a9e0d7e1e9df507c17fac167275b7ae84a7794852a379906daaf4be7e83625', 'ready', 'ikea.com', 'ikea', 0, 'pinned'),
  ('ed950c74a575aca846830719767187e54573cf50d49953ecca2d232e16614609', 'ready', 'nike.com', 'nike', 0, 'pinned'),
  ('b177abeabe44e7ca66d337dd7444c3128c9a370bf63acf5ff7a8c4a3a1914a26', 'ready', 'amazon.de', 'amzn', 0, 'pinned'),
  ('b2a68b262f1426f9c73650875a19869d340159eafb8dd4ee2863d6642c70e5e1', 'ready', 'dhl.de', 'dhl', 0, 'pinned'),
  ('ed86d92439c44580de483d43e0229db1c7f4179ecf82004e0e1f8286647eafc6', 'ready', 'aral.de', 'aral', 0, 'pinned'),
  ('691e05f3599370a78c0b223c055e2ed15d6312f34ab867b8d7e6c67518314252', 'ready', 'o2online.de', 'o2', 0, 'pinned')
ON CONFLICT (label_hash) DO UPDATE SET
  domain = CASE
    WHEN merchant_logo_names.verdict = 'rejected' THEN merchant_logo_names.domain
    WHEN merchant_logo_names.verdict = 'pinned' AND merchant_logo_names.domain IS NOT NULL THEN merchant_logo_names.domain
    ELSE EXCLUDED.domain
  END,
  verdict = CASE
    WHEN merchant_logo_names.verdict = 'rejected' THEN merchant_logo_names.verdict
    ELSE 'pinned'
  END,
  status = CASE
    WHEN merchant_logo_names.verdict = 'rejected' THEN merchant_logo_names.status
    ELSE 'ready'
  END,
  label = coalesce(merchant_logo_names.label, EXCLUDED.label);
