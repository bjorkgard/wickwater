/**
 * Every kind of goods, and how many a headquarters starts with. The table in
 * docs/game-design.md says the same. The order is also the order in the hash.
 */
export const GOODS = {
    logs: 24,
    boards: 44,
    stone: 68,
    fish: 4,
    meat: 6,
    bread: 8,
    grain: 0,
    flour: 0,
    pigs: 0,
    water: 0,
    coal: 16,
    'iron ore': 16,
    iron: 0,
    gold: 0,
    coins: 0,
    beer: 6,
    swords: 6,
    shields: 6,
    boats: 12,
    tongs: 0,
    axe: 6,
    saw: 2,
    'pick-axe': 2,
    hammer: 16,
    shovel: 4,
    crucible: 4,
    'rod and line': 6,
    scythe: 8,
    cleaver: 2,
    'rolling pin': 2,
    bow: 2,
};

/** Every job and rank, and the donkeys, in the same way. */
export const PEOPLE = {
    helper: 52,
    carrier: 0,
    donkey: 8,
    woodcutter: 8,
    forester: 4,
    stonemason: 4,
    fisher: 0,
    hunter: 2,
    scout: 2,
    carpenter: 4,
    butcher: 0,
    miller: 0,
    baker: 0,
    'iron founder': 0,
    armorer: 4,
    metalworker: 2,
    minter: 0,
    brewer: 0,
    shipwright: 0,
    farmer: 0,
    'pig breeder': 0,
    'donkey breeder': 0,
    miner: 10,
    builder: 10,
    geologist: 6,
    planer: 6,
    private: 46,
    'private first class': 0,
    sergeant: 0,
    officer: 0,
    general: 0,
};

export type Kind = keyof typeof GOODS | keyof typeof PEOPLE;

/** Every kind. Its place here is its place in a `Stock`. */
export const KINDS = [...Object.keys(GOODS), ...Object.keys(PEOPLE)] as Kind[];

/** How many of each of `KINDS` there are. Every change makes a new one. */
export type Stock = Int32Array<ArrayBuffer>;

export function startingStock(): Stock {
    return Int32Array.from([...Object.values(GOODS), ...Object.values(PEOPLE)]);
}
