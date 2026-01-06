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

