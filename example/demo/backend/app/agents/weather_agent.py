import re

import httpx


async def get_weather(prompt):
    match = re.search(r"\b(?:in|for|at)\s+(.+?)[.?!]*$", prompt, re.I)
    city = match[1][:80] if match else "Austin"
    async with httpx.AsyncClient(timeout=6) as http:
        location = await http.get("https://geocoding-api.open-meteo.com/v1/search",
                                  params={"name": city, "count": 1})
        result = location.raise_for_status().json().get("results")
        if not result:
            return None
        place = result[0]
        response = await http.get("https://api.open-meteo.com/v1/forecast", params={
            "latitude": place["latitude"], "longitude": place["longitude"],
            "current": "temperature_2m,wind_speed_10m,relative_humidity_2m",
        })
        current = response.raise_for_status().json()["current"]
        return {"city": place["name"], "temperature": current["temperature_2m"],
                "wind": current["wind_speed_10m"], "humidity": current["relative_humidity_2m"]}
