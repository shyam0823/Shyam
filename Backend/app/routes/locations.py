from flask import Blueprint, request, jsonify
from app.database import get_cursor

locations_bp = Blueprint('locations', __name__)

# --------------------------
# GET all locations
# --------------------------
@locations_bp.route('/locations', methods=['GET'])
def get_locations():
    conn, cursor = get_cursor()
    try:
        cursor.execute("SELECT * FROM locations ORDER BY id ASC;")
        rows = cursor.fetchall()

        data = []
        for row in rows:
            data.append({
                'id': row['id'],
                'name': row['name'],
                'phone': row.get('phone'),
                'timezone': row.get('timezone'),
                'schedule_start': str(row.get('schedule_start')) if row.get('schedule_start') else None,
                'schedule_end': str(row.get('schedule_end')) if row.get('schedule_end') else None,
                'address': row.get('address'),
                'apartment_suite': row.get('apartment_suite'),
                'city': row.get('city'),
                'state': row.get('state'),
                'zip_code': row.get('zip_code'),
                'is_active': bool(row.get('is_active', 0)),
                'created_on': row.get('created_on').strftime('%Y-%m-%d %H:%M:%S') if row.get('created_on') else None
            })

        return jsonify(data)
    finally:
        cursor.close()
        conn.close()


# --------------------------
# ADD a new location
# --------------------------
@locations_bp.route('/locations', methods=['POST'])
def add_location():
    data = request.json
    conn, cursor = get_cursor()
    try:
        is_active_val = data.get('is_active', True)
        if isinstance(is_active_val, str):
            is_active_val = is_active_val.lower() in ['true', '1', 'yes']
        elif isinstance(is_active_val, int):
            is_active_val = bool(is_active_val)
        else:
            is_active_val = bool(is_active_val)
        cursor.execute("""
            INSERT INTO locations (
                name, phone, timezone, schedule_start, schedule_end,
                address, apartment_suite, city, state, zip_code, is_active
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            data['name'], data.get('phone'), data.get('timezone'),
            data.get('schedule_start'), data.get('schedule_end'),
            data.get('address'), data.get('apartment_suite', ''),
            data.get('city'), data.get('state'), data.get('zip_code'),
            is_active_val,        ))
        conn.commit()
        return jsonify({'message': 'Location added successfully'}), 201
    finally:
        cursor.close()
        conn.close()


# --------------------------
# UPDATE location
# --------------------------
@locations_bp.route('/locations/<int:location_id>', methods=['PUT'])
def update_location(location_id):
    data = request.json
    conn, cursor = get_cursor()
    try:
        cursor.execute("""
            UPDATE locations
            SET name = %s, phone = %s, timezone = %s, schedule_start = %s, schedule_end = %s,
                address = %s, apartment_suite = %s, city = %s, state = %s, zip_code = %s, is_active = %s
            WHERE id = %s
        """, (
            data['name'], data.get('phone'), data.get('timezone'),
            data.get('schedule_start'), data.get('schedule_end'),
            data.get('address'), data.get('apartment_suite', ''),
            data.get('city'), data.get('state'), data.get('zip_code'),
            int(data.get('is_active', 1)), location_id
        ))
        conn.commit()
        return jsonify({'message': 'Location updated successfully'})
    finally:
        cursor.close()
        conn.close()


# --------------------------
# TOGGLE Active/Inactive
# --------------------------
@locations_bp.route('/locations/<int:location_id>/toggle', methods=['PATCH'])
def toggle_location_status(location_id):
    conn, cursor = get_cursor()
    try:
        cursor.execute("SELECT is_active FROM locations WHERE id = %s", (location_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({'error': 'Location not found'}), 404

        current_status = row['is_active']
        new_status = not current_status

        cursor.execute("UPDATE locations SET is_active = %s WHERE id = %s", (new_status, location_id))
        conn.commit()

        return jsonify({'message': f'Location status updated to {"Active" if new_status else "Inactive"}'})
    finally:
        cursor.close()
        conn.close()
