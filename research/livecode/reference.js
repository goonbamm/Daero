function consume(stock, need, day) {
  const result = { stock: { ...stock }, cost: 0, bought: {} }
  for (const [k, want] of Object.entries(need)) {
    const x = stock[k],
      use = x.expiry < day ? 0 : Math.min(x.qty, want)
    const short = want - use - x.extra
    const packs = Math.ceil(Math.max(0, short) / x.pack)
    result.stock[k] = { ...x, qty: x.qty - use, extra: packs * x.pack - short }
    if (packs) result.bought[k] = packs
    result.cost += packs * x.price
  }
  return result
}
