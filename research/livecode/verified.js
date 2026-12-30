function consume(stock, need, day) {
  const bought = {}
  let totalCost = 0

  // Create a copy of stock to avoid mutation
  const stockCopy = {}
  for (const key in stock) {
    if (stock[key]) {
      stockCopy[key] = { ...stock[key] }
    }
  }

  // Process each ingredient needed
  for (const ingredient in need) {
    const required = need[ingredient]
    const stockItem = stockCopy[ingredient]
    if (!stockItem) continue

    let remaining = required

    // Use original edible quantity first (up to expiry)
    const expiry = stockItem.expiry
    const currentDay = day
    const usableDays = expiry - currentDay + 1
    const usableQty = usableDays > 0 ? Math.min(stockItem.qty, remaining) : 0

    if (usableQty > 0) {
      remaining -= usableQty
      stockItem.qty -= usableQty
    }

    // Use extra (never expires)
    const extra = stockItem.extra
    if (remaining > 0 && extra > 0) {
      const extraUsed = Math.min(extra, remaining)
      remaining -= extraUsed
      // Update extra after consumption
      stockItem.extra -= extraUsed
    }

    // Buy whole packs if needed
    if (remaining > 0 && stockItem.pack && stockItem.price) {
      const packSize = stockItem.pack
      const packPrice = stockItem.price
      const packsNeeded = Math.ceil(remaining / packSize)
      const packQty = packsNeeded * packSize
      bought[ingredient] = packsNeeded
      totalCost += packsNeeded * packPrice
      // Update stock: only add excess beyond need
      stockItem.extra += packQty - remaining
    }
  }
  return { stock: stockCopy, cost: totalCost, bought }
}
