import { styled } from "@mui/material";
import { DictionaryString } from "../../providers/workouts";

export const VisuallyHiddenInput = styled("input")({
  clip: "rect(0 0 0 0)",
  clipPath: "inset(50%)",
  height: 1,
  overflow: "hidden",
  position: "absolute",
  bottom: 0,
  left: 0,
  whiteSpace: "nowrap",
  width: 1,
});

export const createWorkoutPayload = (uploadedJson: DictionaryString): DictionaryString => {
  const deleteProps = [
    "workoutId",
    "ownerId",
    "updatedDate",
    "createdDate",
    "author",
    "estimatedDurationInSecs",
    "estimatedDistanceInMeters",
    "workoutProvider",
    "workoutSourceId",
    "consumer",
    "consumerName",
    "consumerImageURL",
    "consumerWebsiteURL",
    "estimateType",
    "estimatedDistanceUnit",
  ];

  deleteProps.forEach((propName) => {
    if (uploadedJson[propName] !== undefined) {
      delete uploadedJson[propName];
    }
  });

  // Garmin assigns new step ids; clear them at every depth, including inside repeat groups.
  const clearStepIds = (steps: DictionaryString[] = []) => {
    steps.forEach((workoutStep) => {
      workoutStep["stepId"] = null;
      clearStepIds(workoutStep["workoutSteps"]);
    });
  };
  (uploadedJson["workoutSegments"] as DictionaryString[]).forEach((segment) => {
    clearStepIds(segment["workoutSteps"]);
  });

  return uploadedJson;
};
