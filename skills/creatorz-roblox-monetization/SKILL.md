---
name: creatorz-roblox-monetization
description: Sell gamepasses and developer products correctly: server checks, ProcessReceipt idempotency, product info and policy-safe prompts.
---

# Monetization

Docs: https://create.roblox.com/docs/production/monetization · https://create.roblox.com/docs/reference/engine/classes/MarketplaceService

## Gamepasses vs developer products

- **Gamepass**: one-time purchase, permanent entitlement. Check it on the server with
  `UserOwnsGamePassAsync` before granting the perk.
- **Developer product**: repeatable purchase (coins, boosts). Grant it in `ProcessReceipt`, which
  Roblox retries until you return `PurchaseGranted`.

```lua
local MarketplaceService = game:GetService("MarketplaceService")
local DataStoreService = game:GetService("DataStoreService")
local receipts = DataStoreService:GetDataStore("Receipts_v1")

local PRODUCT_COINS = 1234567890 -- your developer product id

MarketplaceService.ProcessReceipt = function(receiptInfo)
	local player = game:GetService("Players"):GetPlayerByUserId(receiptInfo.PlayerId)
	if not player then
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end

	-- Idempotency: the same PurchaseId may arrive again after a crash.
	local already = receipts:GetAsync("receipt_" .. receiptInfo.PurchaseId)
	if already then
		return Enum.ProductPurchaseDecision.PurchaseGranted
	end

	if receiptInfo.ProductId == PRODUCT_COINS then
		local ok = grantCoins(player, 1000) -- your own persisted grant
		if not ok then
			return Enum.ProductPurchaseDecision.NotProcessedYet
		end
	end

	local saved = pcall(function()
		receipts:SetAsync("receipt_" .. receiptInfo.PurchaseId, true)
	end)
	if not saved then
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	return Enum.ProductPurchaseDecision.PurchaseGranted
end
```

Return `PurchaseGranted` only after the grant is persisted. Returning it before a DataStore write
means a crash can lose the purchase; returning `NotProcessedYet` makes Roblox retry later.

## Prompting

- `MarketplaceService:PromptGamePassPurchase(player, gamePassId)`
- `MarketplaceService:PromptProductPurchase(player, productId)`
- `MarketplaceService:PromptPurchase(player, assetId)`
- `MarketplaceService:GetProductInfo(id, Enum.InfoType.GamePass)` for name/price/icon.
- Prompts must come from a user action (button click), not automatically on join.

## Policy

- Do not mislead about what a purchase grants; show the item and the price before prompting.
- Do not gate the entire experience behind a purchase unless the experience is marked paid access.
- No real-money trading, gambling or loot boxes that violate Roblox policy.
- Test with a separate account: Studio purchases are not real, and prices can differ.

## Checklist

- [ ] Gamepass perks checked server-side, not from a client flag.
- [ ] `ProcessReceipt` idempotent by `PurchaseId` and persisted.
- [ ] `NotProcessedYet` returned on any failure.
- [ ] Prompts triggered by an explicit click.
- [ ] Product/gamepass ids are constants, not strings from the client.
