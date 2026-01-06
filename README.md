Bynry Backend Engineering Intern – Case Study
Name: Aradhana Hingane
Date: 6 Jan 2026
Inventory Management System for B2B SaaS

Part 1: Code Review & Debugging (30 minutes)
1. Issues Identified:
After reviewing the given API endpoint, the following technical and business logic issues were identified:

No input validation: The API directly accesses fields from request.json without validating required fields, data types, or missing values.
SKU uniqueness not enforced: SKUs are required to be unique across the platform, but the code does not check for existing SKUs before creating a product.
Incorrect product–warehouse relationship: The product is directly associated with a single warehouse_id, even though products can exist in multiple warehouses.
Lack of transactional integrity: Product creation and inventory creation are committed in two separate database transactions.
No error handling or rollback mechanism: If inventory creation fails after the product is committed, the system is left in an inconsistent state.
Price precision not handled: The price field is directly accepted without ensuring it supports decimal values correctly.
Assumption that all fields are mandatory: The code assumes fields like initial_quantity and warehouse_id are always present, even though some fields may be optional.
No handling of duplicate inventory records: There is no check to ensure inventory for the same product and warehouse does not already exist.

2. Impact in Production:
Each of the above issues can cause serious problems in a real-world production environment:

Missing validation: Invalid or incomplete requests can cause runtime errors or corrupt data in the database.
Duplicate SKUs: Duplicate SKUs can break product identification, reporting, and integrations with external systems.
Incorrect data modeling: Tying a product to a single warehouse limits scalability and breaks the business requirement of multi-warehouse support.
Partial data creation: If inventory creation fails after product creation, orphaned products may exist without inventory records.
Data inconsistency: Lack of rollback can cause mismatches between products and inventory, leading to incorrect stock reporting.
Incorrect pricing: Improper handling of decimal prices can result in rounding errors and financial inaccuracies.
Unexpected crashes: Missing optional fields can cause unhandled exceptions, leading to API failures.
Inventory duplication: Duplicate inventory records can cause incorrect stock counts and alerting issues.


3. Corrected Implementation:

@app.route('/api/products', methods=['POST'])
def create_product():
    data = request.json

    # Basic validation
    required_fields = ['name', 'sku', 'price', 'warehouse_id', 'initial_quantity']
    for field in required_fields:
        if field not in data:
            return {"error": f"{field} is required"}, 400

    # Check SKU uniqueness
    existing_product = Product.query.filter_by(sku=data['sku']).first()
    if existing_product:
        return {"error": "SKU must be unique"}, 409

    try:
        # Use transaction to ensure atomicity
        with db.session.begin():
            product = Product(
                name=data['name'],
                sku=data['sku'],
                price=Decimal(data['price'])
            )
            db.session.add(product)
            db.session.flush()  # Ensures product.id is available

            inventory = Inventory(
                product_id=product.id,
                warehouse_id=data['warehouse_id'],
                quantity=data['initial_quantity']
            )
            db.session.add(inventory)

        return {
            "message": "Product created successfully",
            "product_id": product.id
        }, 201

    except Exception as e:
        db.session.rollback()
        return {"error": "Failed to create product"}, 500




4. Assumptions:
SKU must be globally unique across the platform.
initial_quantity is required when creating inventory.
A product can exist without inventory in other warehouses.
Warehouse existence is validated elsewhere in the system.
Price values are stored using a decimal-compatible data type.



Part 2: Database Design (25 minutes)
1. Proposed Schema:
Based on the given requirements, the following database schema is proposed to support multi-company, multi-warehouse inventory management with suppliers, bundles, and inventory tracking.

companies
id (PK, INT)
name (VARCHAR)
created_at (TIMESTAMP)

warehouses
id (PK, INT)
company_id (FK → companies.id)
name (VARCHAR)
location (VARCHAR)
created_at (TIMESTAMP)

products
id (PK, INT)
company_id (FK → companies.id)
name (VARCHAR)
sku (VARCHAR, UNIQUE)
price (DECIMAL)
is_bundle (BOOLEAN)
created_at (TIMESTAMP)
inventory
id (PK, INT)
product_id (FK → products.id)
warehouse_id (FK → warehouses.id)
quantity (INT)
updated_at (TIMESTAMP)
Constraint: UNIQUE (product_id, warehouse_id)

inventory_logs
id (PK, INT)
product_id (FK → products.id)
warehouse_id (FK → warehouses.id)
change_type (ENUM: IN, OUT, ADJUSTMENT)
quantity_changed (INT)
created_at (TIMESTAMP)

suppliers
id (PK, INT)
name (VARCHAR)
contact_email (VARCHAR)
created_at (TIMESTAMP)

product_suppliers
id (PK, INT)
product_id (FK → products.id)
supplier_id (FK → suppliers.id)
is_primary (BOOLEAN)

product_bundles
id (PK, INT)
bundle_product_id (FK → products.id)
child_product_id (FK → products.id)
quantity (INT)

2. Relationships:
A company can have multiple warehouses.
A company can have multiple products.
A product can exist in multiple warehouses through the inventory table.
A product can have multiple suppliers.
A supplier can supply multiple products.
A bundle product can contain multiple child products.
Inventory changes are tracked using inventory_logs.

3. Design Decisions:
Inventory as a separate table: Inventory is modeled separately to support products stored in multiple warehouses with independent quantities.
Inventory logs for auditability: An inventory_logs table is included to track historical stock changes for reporting, auditing, and alert calculations.
Many-to-many supplier relationship: Products and suppliers are linked via a junction table to support multiple suppliers per product.
Bundle support via self-referencing table: Bundles are implemented using a self-referencing product_bundles table, allowing flexible product compositions.
Indexes and constraints:
Unique constraint on sku to enforce global uniqueness
Composite unique constraint on (product_id, warehouse_id) in inventory
Indexes on frequently queried fields such as sku, product_id, and warehouse_id
Scalability and flexibility: The schema supports future features such as multiple companies, warehouse expansion, and advanced analytics without major changes.


4. Missing Requirements & Questions:
The following clarifications would be required from the product team to finalize the design:
Can suppliers be shared across multiple companies, or are they company-specific?
Can bundles contain other bundles, or only simple products?
Should inventory alerts be calculated per warehouse or aggregated at the company level?
How is “recent sales activity” defined (time window, minimum transactions)?
Should inventory logs capture user/system actions for audit purposes?
Are soft deletes required for products, warehouses, or suppliers?
Can a product exist without any supplier assigned?



Part 3: API Implementation (35 minutes)
1. Assumptions
Due to incomplete business requirements, the following assumptions were made:
Low stock threshold is stored per product in the products table.
“Recent sales activity” means at least one sale in the last 30 days.
Sales data is stored in a sales table with product, warehouse, and quantity details.
Low stock alerts are generated per warehouse, not aggregated across the company.
Each product has one primary supplier used for reordering.
Days until stockout is calculated using average daily sales from recent sales data.
Products with zero recent sales activity are excluded from alerts.

2. Approach & Logic
The endpoint returns low-stock alerts for all warehouses belonging to a company.
The high-level approach is as follows:
Fetch all warehouses associated with the given company.
Identify products with recent sales activity.
Retrieve current inventory levels per product per warehouse.
Compare current stock against the product’s low-stock threshold.
Calculate estimated days until stockout using average daily sales.
Fetch supplier details for reordering.
Return alerts in the specified response format.


3. API Implementation
Endpoint:
GET /api/companies/:companyId/alerts/low-stock

Sample Implementation (Express JS):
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

Explanation:
Uses async/await for clean asynchronous control
Filters warehouses by company
Processes inventory per warehouse
Checks recent sales within a 30-day window
Calculates days until stockout using average daily sales
Includes supplier details for reordering
Returns response exactly in the expected format



4. Edge Cases Considered
Products with no recent sales are ignored
Handles missing suppliers gracefully
Avoids division by zero
Warehouses with no inventory are skipped
Safe error handling using try/catch

