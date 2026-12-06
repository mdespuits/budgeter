import { TripPlan } from "@/trip/trip-plan";

/**
 * A made-up trip: 2 adults and 4 children (14, 13, 4, 2) in summer. Fly AAA → BBB, 5 nights of
 * Airbnb and a 5-day minivan while the car is repaired, drive to North City
 * for 4 nights, on to family in Lake Town, back to Gateway City, a hotel by the
 * airport, and fly home. Every name and figure is invented.
 */
export function familySummerTrip(): TripPlan {
  let trip = TripPlan.start("summer", "Summer in the States", "2027-06-20")
    .bring(2, [14, 13, 4, 2])
    .addFlight()
    .addDrive()
    .addDrive()
    .addDrive()
    .addFlight();
  const [toGateway, toNorth, toLake, toGatewayAgain, home] = trip.legs.map((leg) => leg.id) as [
    string,
    string,
    string,
    string,
    string,
  ];
  trip = trip
    .reviseLeg(toGateway, { from: "AAA", to: "BBB", fare: 27_500, bags: 4 })
    .reviseLeg(toNorth, { from: "Gateway City", to: "North City", miles: 1_250 })
    .reviseLeg(toLake, { from: "North City", to: "Lake Town", miles: 250 })
    .reviseLeg(toGatewayAgain, { from: "Lake Town", to: "Gateway City", miles: 1_000 })
    .reviseLeg(home, { from: "BBB", to: "AAA", fare: 27_500, bags: 4 })
    .addStay("airbnb")
    .addStay("airbnb")
    .addStay("family")
    .addStay("hotel");
  const [gateway, north, lake, airport] = trip.stays.map((stay) => stay.id) as [
    string,
    string,
    string,
    string,
  ];
  return trip
    .reviseStay(gateway, { place: "Gateway City", nights: 5 })
    .reviseStay(north, { place: "North City", nights: 4 })
    .reviseStay(lake, { place: "Lake Town", nights: 3 })
    .reviseStay(airport, { place: "near BBB", nights: 1 })
    .rentCar(5)
    .addExtra("Car repair", 250_000, 500_000);
}
