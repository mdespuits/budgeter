import { BedDouble } from "lucide-react";
import { LineActions } from "@/components/line-actions";
import { Button } from "@/components/ui/button";
import { LODGING_LABELS, type TripEstimate } from "@/trip/trip-estimate";
import { LODGING_TYPES, type Stay, type TripPlan } from "@/trip/trip-plan";
import {
  Check,
  Choice,
  Field,
  OptionalUsdField,
  TextField,
  type TripEdit,
  WholeField,
} from "./trip-fields";

export function StaysStep({
  trip,
  estimate,
  edit,
}: {
  trip: TripPlan;
  estimate: TripEstimate;
  edit: TripEdit;
}) {
  const fallback = (stay: Stay) =>
    trip.seasonal(stay.type === "airbnb" ? "airbnbNightly" : "hotelNightly");
  const { roadNights } = estimate.route;

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Where you sleep, other than hotels on driving days, which are worked out from the miles.
        Leave the nightly rate empty to use the default shown in grey.
      </p>
      {trip.stays.map((stay, index) => {
        const change = (changes: Partial<Omit<Stay, "id">>) =>
          edit((t) => t.reviseStay(stay.id, changes));
        return (
          <div key={stay.id} className="grid gap-2 rounded-lg border p-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <BedDouble className="size-4" />
              <span className="mr-auto">Stay {index + 1}</span>
              <LineActions
                name={`stay ${index + 1}`}
                position={index}
                count={trip.stays.length}
                onMove={(to) => edit((t) => t.moveStay(stay.id, to < index ? -1 : 1))}
                onRemove={() => edit((t) => t.removeStay(stay.id))}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_10rem_9rem]">
              <Field text="Where" className="col-span-2 sm:col-span-1">
                <TextField
                  label={`Stay ${index + 1} place`}
                  text={stay.place}
                  onSave={(place) => change({ place })}
                />
              </Field>
              <Field text="Nights">
                <WholeField
                  label={`Stay ${index + 1} nights`}
                  value={stay.nights}
                  max={365}
                  onSave={(nights) => change({ nights })}
                />
              </Field>
              <Field text="Type">
                <Choice
                  label={`Stay ${index + 1} type`}
                  value={stay.type}
                  options={LODGING_TYPES.map((type) => [type, LODGING_LABELS[type]] as const)}
                  onChange={(type) => change({ type })}
                />
              </Field>
              {stay.type !== "family" && (
                <Field text={stay.type === "hotel" ? "Per room, per night" : "Per night"}>
                  <OptionalUsdField
                    label={`Stay ${index + 1} nightly rate`}
                    minor={stay.nightly}
                    fallback={fallback(stay)}
                    onSave={(nightly) => change({ nightly })}
                  />
                </Field>
              )}
            </div>
            {stay.type !== "family" && (
              <Check
                label="Booked (the price is known)"
                checked={stay.booked}
                onChange={(booked) => change({ booked })}
              />
            )}
          </div>
        );
      })}
      {trip.stays.length === 0 && <p className="text-sm">No stays yet.</p>}
      <Button
        variant="outline"
        className="justify-self-start"
        onClick={() => edit((t) => t.addStay())}
      >
        <BedDouble /> Add a stay
      </Button>
      {roadNights > 0 && (
        <p className="text-sm text-muted-foreground">
          Plus {roadNights} {roadNights === 1 ? "hotel night" : "hotel nights"} on driving days.
        </p>
      )}
    </div>
  );
}
