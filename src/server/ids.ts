/** Whether an address could name a row: anything else, or too big for an integer column, cannot. */
export const isId = (text: string) => /^[1-9]\d{0,8}$/.test(text)
