export const enum BlockId {
  AIR = 0,
  BEDROCK = 1,
  STONE = 2,
  ROCK_ORANGE = 3,
  ROCK_TAN = 4,
  ROCK_RED = 5,
  DIRT = 6,
  GRASS = 7,
  SAND = 8,
  GRAVEL = 9,
  WATER = 10,
  LOG_OAK = 11,
  LEAVES_OAK = 12,
  LOG_SPRUCE = 13,
  LEAVES_SPRUCE = 14,
  PLANK = 15,
  COBBLE = 16,
  ROOF_TILE = 17,
  CHARRED = 18,
}

export const TILE_NAMES = [
  'bedrock',       // 0
  'stone',         // 1
  'rock_orange',   // 2
  'rock_tan',      // 3
  'rock_red',      // 4
  'dirt',          // 5
  'grass_top',     // 6
  'grass_side',    // 7
  'sand',          // 8
  'gravel',        // 9
  'water',         // 10
  'log_oak_top',   // 11
  'log_oak_side',  // 12
  'leaves_oak',    // 13
  'log_spruce_top',  // 14
  'log_spruce_side', // 15
  'leaves_spruce', // 16
  'plank',         // 17
  'cobble',        // 18
  'roof_tile',     // 19
  'charred',       // 20
] as const;

export type TileName = (typeof TILE_NAMES)[number];

const TILE_INDEX: Record<TileName, number> = Object.fromEntries(
  TILE_NAMES.map((name, idx) => [name, idx]),
) as Record<TileName, number>;

export interface BlockDef {
  id: BlockId;
  name: string;
  solid: boolean;
  transparent: boolean;
  alphaTest: boolean;
  top: number;
  side: number;
  bottom: number;
}

function def(
  id: BlockId,
  name: string,
  opts: {
    solid?: boolean;
    transparent?: boolean;
    alphaTest?: boolean;
    top: TileName;
    side?: TileName;
    bottom?: TileName;
  },
): BlockDef {
  return {
    id,
    name,
    solid: opts.solid ?? true,
    transparent: opts.transparent ?? false,
    alphaTest: opts.alphaTest ?? false,
    top: TILE_INDEX[opts.top],
    side: TILE_INDEX[opts.side ?? opts.top],
    bottom: TILE_INDEX[opts.bottom ?? opts.top],
  };
}

export const BLOCKS: Record<BlockId, BlockDef> = {
  [BlockId.AIR]: {
    id: BlockId.AIR,
    name: 'air',
    solid: false,
    transparent: true,
    alphaTest: false,
    top: 0,
    side: 0,
    bottom: 0,
  },
  [BlockId.BEDROCK]: def(BlockId.BEDROCK, 'bedrock', { top: 'bedrock' }),
  [BlockId.STONE]: def(BlockId.STONE, 'stone', { top: 'stone' }),
  [BlockId.ROCK_ORANGE]: def(BlockId.ROCK_ORANGE, 'rock_orange', { top: 'rock_orange' }),
  [BlockId.ROCK_TAN]: def(BlockId.ROCK_TAN, 'rock_tan', { top: 'rock_tan' }),
  [BlockId.ROCK_RED]: def(BlockId.ROCK_RED, 'rock_red', { top: 'rock_red' }),
  [BlockId.DIRT]: def(BlockId.DIRT, 'dirt', { top: 'dirt' }),
  [BlockId.GRASS]: def(BlockId.GRASS, 'grass', {
    top: 'grass_top',
    side: 'grass_side',
    bottom: 'dirt',
  }),
  [BlockId.SAND]: def(BlockId.SAND, 'sand', { top: 'sand' }),
  [BlockId.GRAVEL]: def(BlockId.GRAVEL, 'gravel', { top: 'gravel' }),
  [BlockId.WATER]: def(BlockId.WATER, 'water', {
    solid: false,
    transparent: true,
    top: 'water',
  }),
  [BlockId.LOG_OAK]: def(BlockId.LOG_OAK, 'log_oak', {
    top: 'log_oak_top',
    side: 'log_oak_side',
  }),
  [BlockId.LEAVES_OAK]: def(BlockId.LEAVES_OAK, 'leaves_oak', {
    solid: true,
    transparent: true,
    alphaTest: true,
    top: 'leaves_oak',
  }),
  [BlockId.LOG_SPRUCE]: def(BlockId.LOG_SPRUCE, 'log_spruce', {
    top: 'log_spruce_top',
    side: 'log_spruce_side',
  }),
  [BlockId.LEAVES_SPRUCE]: def(BlockId.LEAVES_SPRUCE, 'leaves_spruce', {
    solid: true,
    transparent: true,
    alphaTest: true,
    top: 'leaves_spruce',
  }),
  [BlockId.PLANK]: def(BlockId.PLANK, 'plank', { top: 'plank' }),
  [BlockId.COBBLE]: def(BlockId.COBBLE, 'cobble', { top: 'cobble' }),
  [BlockId.ROOF_TILE]: def(BlockId.ROOF_TILE, 'roof_tile', { top: 'roof_tile' }),
  [BlockId.CHARRED]: def(BlockId.CHARRED, 'charred', { top: 'charred' }),
};

export const BLOCK_LIST: BlockDef[] = Array.from({ length: 19 }, (_, i) => BLOCKS[i as BlockId]);
