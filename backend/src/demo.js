import zlib from 'node:zlib';

export const DEMO = process.env.DEMO === '1';

export const DEMO_PROFILE = {
  id: '999999999999999999',
  username: 'zunder_demo',
  name: 'Zunder Demo',
  avatar: null,
  discriminator: '0',
};

export const DEMO_GUILDS = [
  {
    id: '111111111111111111',
    name: 'Comunidade Horizonte',
    icon: null,
    banner: null,
    owner: true,
    permissions: '8',
  },
  {
    id: '222222222222222222',
    name: 'Cópia de teste',
    icon: null,
    banner: null,
    owner: true,
    permissions: '8',
  },
  {
    id: '333333333333333333',
    name: 'Servidor de reserva',
    icon: null,
    banner: null,
    owner: true,
    permissions: '8',
  },
  {
    id: '444444444444444444',
    name: 'Projeto Aurora',
    icon: null,
    banner: null,
    owner: false,
    permissions: '32',
  },
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

export function solidPng(width, height, color = [139, 92, 246, 255]) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const offset = row + 1 + x * 4;
      const gradient = Math.round((x / Math.max(1, width - 1)) * 24);
      raw[offset] = Math.min(255, color[0] + gradient);
      raw[offset + 1] = Math.min(255, color[1] + gradient);
      raw[offset + 2] = Math.min(255, color[2] + gradient);
      raw[offset + 3] = color[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export const DEMO_ICON = solidPng(128, 128, [119, 66, 219, 255]);
export const DEMO_BANNER = solidPng(512, 128, [72, 48, 118, 255]);
export const DEMO_ICON_DATA = `data:image/png;base64,${DEMO_ICON.toString('base64')}`;
export const DEMO_BANNER_DATA = `data:image/png;base64,${DEMO_BANNER.toString('base64')}`;

const DEMO_EMOJI_SVG = (face) => (
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#7742db"/><text x="32" y="44" font-size="34" text-anchor="middle">${face}</text></svg>`,
  )}`
);

export const DEMO_EMOJIS = [
  { id: '900000000000000001', name: 'zunder', animated: false, url: DEMO_EMOJI_SVG('⚡') },
  { id: '900000000000000002', name: 'feliz', animated: false, url: DEMO_EMOJI_SVG('😄') },
  { id: '900000000000000003', name: 'coracao', animated: false, url: DEMO_EMOJI_SVG('💜') },
  { id: '900000000000000004', name: 'fogo', animated: false, url: DEMO_EMOJI_SVG('🔥') },
  { id: '900000000000000005', name: 'estrela', animated: false, url: DEMO_EMOJI_SVG('⭐') },
  { id: '900000000000000006', name: 'festa', animated: false, url: DEMO_EMOJI_SVG('🎉') },
];

export function isDemoCredential(credential) {
  return DEMO && String(credential) === 'demo';
}

export function isDemoAccount(accountId) {
  return DEMO && String(accountId) === DEMO_PROFILE.id;
}
