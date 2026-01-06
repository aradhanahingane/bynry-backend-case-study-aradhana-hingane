const express = require("express");
const router = express.Router();
const { Op } = require("sequelize");

router.get(
  "/api/companies/:companyId/alerts/low-stock",
  async (req, res) => {
    const { companyId } = req.params;
    const alerts = [];

    try {
      // Fetch warehouses for the company
      const warehouses = await Warehouse.findAll({
        where: { company_id: companyId }
      });

      for (const warehouse of warehouses) {
        // Fetch inventory items for warehouse
        const inventoryItems = await Inventory.findAll({
          where: { warehouse_id: warehouse.id }
        });

        for (const item of inventoryItems) {
          const product = await Product.findByPk(item.product_id);

          // Fetch recent sales (last 30 days)
          const recentSales = await Sale.sum("quantity", {
            where: {
              product_id: product.id,
              warehouse_id: warehouse.id,
              created_at: {
                [Op.gte]: new Date(
                  Date.now() - 30 * 24 * 60 * 60 * 1000
                )
              }
            }
          });

          // Skip products with no recent sales
          if (!recentSales || recentSales === 0) continue;

          const threshold = product.low_stock_threshold;

          if (item.quantity < threshold) {
            const avgDailySales = recentSales / 30;
            const daysUntilStockout =
              avgDailySales > 0
                ? Math.floor(item.quantity / avgDailySales)
                : null;

            // Fetch primary supplier
            const productSupplier = await ProductSupplier.findOne({
              where: {
                product_id: product.id,
                is_primary: true
              },
              include: [Supplier]
            });

            alerts.push({
              product_id: product.id,
              product_name: product.name,
              sku: product.sku,
              warehouse_id: warehouse.id,
              warehouse_name: warehouse.name,
              current_stock: item.quantity,
              threshold: threshold,
              days_until_stockout: daysUntilStockout,
              supplier: productSupplier
                ? {
                    id: productSupplier.Supplier.id,
                    name: productSupplier.Supplier.name,
                    contact_email:
                      productSupplier.Supplier.contact_email
                  }
                : null
            });
          }
        }
      }

      return res.status(200).json({
        alerts,
        total_alerts: alerts.length
      });
    } catch (error) {
      console.error(error);
      return res
        .status(500)
        .json({ error: "Failed to fetch low stock alerts" });
    }
  }
);

module.exports = router;
