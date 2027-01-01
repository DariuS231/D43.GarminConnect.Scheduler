import * as React from 'react';
import DialogContentText from '@mui/material/DialogContentText';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Toolbar from '@mui/material/Toolbar';
import Slider from '@mui/material/Slider';
import { WorkoutsDialog } from '../workoutsDialog';
import { WorkoutsContext } from '../../providers/workouts';
import { LoadingContext } from '../../providers/loading';
import { WorkoutScreen, WorkoutsManagementContext } from '../../providers/workoutsManagement';
import { createWorkoutPayload } from '../workoutImporter/workoutImporter.utils';
import { applyEdits, convertedTotalSeconds, convertToTreadmill, groupRows } from './workoutTreadmill.utils';
import {
  formatDistance,
  formatDuration,
  isOnTarget,
  paceSecondsPerKm,
  parseDuration,
  secondsFromPace,
  sliderBounds
} from './workoutTreadmill.math';
import { ITreadmillConversion, ITreadmillRow, ITreadmillRowNode, NotConvertedReason } from './workoutTreadmill.types';

import * as classes from './workoutTreadmill.module.scss';

/** Garmin's step type keys as the Garmin Connect editor names them. */
const STEP_NAMES: Record<string, string> = {
  warmup: 'Warm up',
  cooldown: 'Cool down',
  interval: 'Run',
  recovery: 'Recover',
  rest: 'Rest',
  other: 'Other'
};

/** Left-edge accent per step type, so step kinds are told apart at a glance. */
const STEP_ACCENTS: Record<string, string> = {
  warmup: 'warning.main',
  interval: 'primary.main',
  recovery: 'grey.400',
  rest: 'grey.400',
  cooldown: 'success.main'
};

const REASON_TEXT: Record<NotConvertedReason, string> = {
  'not-distance': 'not a distance step',
  'no-pace-target': 'no pace target',
  'pace-zone': 'pace zone'
};

type Field = 'pace' | 'time';
const fieldKey = (row: ITreadmillRow, field: Field): string => `${row.key}:${field}`;

export const WorkoutTreadmill = (): JSX.Element => {
  const { state, actions } = React.useContext(WorkoutsContext);
  const loadingCtx = React.useContext(LoadingContext);
  const screenCtx = React.useContext(WorkoutsManagementContext);
  const isActive = screenCtx.state.activeScreen === WorkoutScreen.Treadmill;

  const [conversion, setConversion] = React.useState<ITreadmillConversion | undefined>();
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [saveFailed, setSaveFailed] = React.useState(false);
  const [secondsByKey, setSecondsByKey] = React.useState<Record<string, number>>({});
  const [textByKey, setTextByKey] = React.useState<Record<string, string>>({});
  const [invalidKeys, setInvalidKeys] = React.useState<Record<string, boolean>>({});
  const [name, setName] = React.useState('');

  const { selected } = state;
  React.useEffect(() => {
    if (!isActive || !selected) {
      return;
    }
    let cancelled = false;
    setConversion(undefined);
    setLoadFailed(false);
    setSaveFailed(false);
    setTextByKey({});
    setInvalidKeys({});
    loadingCtx.actions.show('Loading workout...');
    actions.getWorkoutDetails(selected)
      .then((details) => {
        if (cancelled) return;
        const result = convertToTreadmill(details as unknown as Record<string, unknown>);
        setConversion(result);
        setSecondsByKey(Object.fromEntries(
          result.rows.filter((r) => r.converted).map((r) => [r.key, r.seconds as number])
        ));
        setName(`${String(result.workout.workoutName ?? selected.workoutName)} (Treadmill)`);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => {
        loadingCtx.actions.hide();
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, selected]);

  if (!isActive) {
    return <></>;
  }

  const close = (): void => {
    actions.setSelected();
    screenCtx.actions.setActive(WorkoutScreen.List);
  };

  const onCancelClick = (event: React.MouseEvent<HTMLElement>): boolean => {
    close();
    event.stopPropagation();
    event.preventDefault();
    return false;
  };

  const onEdit = (row: ITreadmillRow, field: Field, text: string): void => {
    const parsed = parseDuration(text);
    const other = fieldKey(row, field === 'pace' ? 'time' : 'pace');
    setTextByKey({ ...textByKey, [fieldKey(row, field)]: text, [other]: '' });
    const otherValid = { ...invalidKeys, [other]: false };
    if (parsed === undefined) {
      setInvalidKeys({ ...otherValid, [fieldKey(row, field)]: true });
      return;
    }
    setInvalidKeys({ ...otherValid, [fieldKey(row, field)]: false });
    const seconds = field === 'time' ? parsed : secondsFromPace(row.distanceMeters as number, parsed);
    setSecondsByKey({ ...secondsByKey, [row.key]: seconds });
  };

  /** Sets a row's seconds from its slider, replacing whatever was typed in its fields. */
  const onSlide = (row: ITreadmillRow, pace: number): void => {
    const keys = [fieldKey(row, 'pace'), fieldKey(row, 'time')];
    setTextByKey({ ...textByKey, [keys[0]]: '', [keys[1]]: '' });
    setInvalidKeys({ ...invalidKeys, [keys[0]]: false, [keys[1]]: false });
    setSecondsByKey({ ...secondsByKey, [row.key]: secondsFromPace(row.distanceMeters as number, pace) });
  };

  const renderSlider = (row: ITreadmillRow): JSX.Element => {
    const range = row.paceRange as [number, number];
    const { min, max } = sliderBounds(range);
    const pace = paceSecondsPerKm(row.distanceMeters as number, secondsByKey[row.key]);
    const paceLabel = (value: number): string => formatDuration(Math.round(value));
    return (
      <Box sx={{ px: 2, pt: 1 }}>
        <Slider
          aria-label="Pace slider"
          size="small"
          min={min}
          max={max}
          step={1}
          value={Math.min(max, Math.max(min, pace))}
          marks={[...new Set(range.map(Math.round))].map((value) => ({ value, label: paceLabel(value) }))}
          valueLabelDisplay="auto"
          valueLabelFormat={paceLabel}
          color={isOnTarget(pace, range) ? 'primary' : 'warning'}
          onChange={(_, value) => onSlide(row, value as number)}
        />
      </Box>
    );
  };

  const displayed = (row: ITreadmillRow, field: Field): string => {
    const key = fieldKey(row, field);
    if (textByKey[key]) {
      return textByKey[key];
    }
    if (invalidKeys[key]) {
      return '';
    }
    const seconds = secondsByKey[row.key];
    return field === 'time'
      ? formatDuration(seconds)
      : formatDuration(Math.round(paceSecondsPerKm(row.distanceMeters as number, seconds)));
  };

  const rows = conversion?.rows ?? [];
  const hasConverted = rows.some((r) => r.converted);
  const hasInvalid = Object.values(invalidKeys).some(Boolean);
  const canSave = !!conversion && hasConverted && !hasInvalid && name.trim() !== '';

  const onSaveClick = async (): Promise<boolean> => {
    if (!conversion || !canSave) {
      return false;
    }
    const payload = createWorkoutPayload({ ...applyEdits(conversion, secondsByKey), workoutName: name.trim() });
    setSaveFailed(false);
    loadingCtx.actions.show('Saving treadmill workout...');
    try {
      await actions.importWorkout(payload);
    } catch {
      setSaveFailed(true);
      return false;
    } finally {
      loadingCtx.actions.hide();
    }
    close();
    return false;
  };

  const stepName = (row: ITreadmillRow): string =>
    row.kind === 'repeat' ? row.label : STEP_NAMES[row.label] ?? row.label;

  const renderField = (row: ITreadmillRow, field: Field): JSX.Element => (
    <Box key={field}>
      <Typography variant="caption" color="text.secondary">{field === 'pace' ? 'Pace /km' : 'Time'}</Typography>
      <div className={classes.workoutTreadmillStepInput}>
        <TextField
          size="small"
          inputProps={{ 'aria-label': field === 'pace' ? 'Pace' : 'Time' }}
          value={displayed(row, field)}
          error={!!invalidKeys[fieldKey(row, field)]}
          onChange={(e) => onEdit(row, field, e.target.value)}
        />
      </div>
    </Box>
  );

  const renderStepBlock = (row: ITreadmillRow): JSX.Element => {
    const name = stepName(row);
    const note = row.description && row.description.toLowerCase() !== name.toLowerCase() ? row.description : undefined;
    return (
      <Paper
        key={row.key}
        variant="outlined"
        role="group"
        aria-label={name}
        sx={{ p: 1.5, borderLeft: 4, borderLeftColor: STEP_ACCENTS[row.label] ?? 'grey.400' }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
          <Box sx={{ flex: '1 1 10rem', minWidth: 0 }}>
            <Typography variant="subtitle2">{name}</Typography>
            {note && <Typography variant="body2" color="text.secondary">{note}</Typography>}
          </Box>
          {row.distanceMeters !== undefined && (
            <Typography variant="body2" sx={{ minWidth: '4rem' }}>{formatDistance(row.distanceMeters)}</Typography>
          )}
          {row.converted
            ? (['pace', 'time'] as Field[]).map((field) => renderField(row, field))
            : (
              <Typography variant="body2" color="text.secondary">
                {`not converted (${REASON_TEXT[row.reason as NotConvertedReason]})`}
              </Typography>
              )}
        </Box>
        {row.converted && renderSlider(row)}
      </Paper>
    );
  };

  const renderNode = ({ row, children }: ITreadmillRowNode): JSX.Element => row.kind === 'repeat'
    ? (
      <Paper
        key={row.key}
        variant="outlined"
        role="group"
        aria-label={stepName(row)}
        sx={{ p: 1.5, bgcolor: 'action.hover' }}
      >
        <Typography variant="subtitle2" sx={{ mb: 1 }}>{stepName(row)}</Typography>
        <Stack spacing={1}>{children.map(renderNode)}</Stack>
      </Paper>
      )
    : renderStepBlock(row);

  const workoutName = String(conversion?.workout.workoutName ?? selected?.workoutName ?? '');

  return (
    <WorkoutsDialog
      title={`Treadmill version of ${workoutName}`}
      maxWidth="md"
      onCancelClick={onCancelClick}
      onSaveClick={onSaveClick}
      disableSaveButton={!canSave}
    >
      <DialogContentText>
        Distance steps with a pace range are converted to time. Adjust the pace or time of any step, then save it as a
        new workout.
      </DialogContentText>
      {loadFailed && <Alert severity="error" sx={{ mt: 2 }}>Couldn&apos;t load this workout from Garmin Connect.</Alert>}
      {saveFailed && <Alert severity="error" sx={{ mt: 2 }}>Couldn&apos;t save the treadmill workout to Garmin Connect.</Alert>}
      {conversion && !hasConverted && (
        <Alert severity="info" sx={{ mt: 2 }}>This workout has no distance steps with a pace target to convert.</Alert>
      )}
      {conversion && (
        <Grid container spacing={2} paddingTop={3}>
          <Grid item xs={12}>
            <Toolbar sx={{ pl: { sm: 2 }, pr: { xs: 1, sm: 1 } }}>
              <Typography sx={{ flex: '80%' }} variant="h6" component="div">Steps</Typography>
              <Typography variant="subtitle1" component="div" noWrap>
                {`Converted total ≈ ${formatDuration(convertedTotalSeconds(rows, secondsByKey))}`}
              </Typography>
            </Toolbar>
            <Stack spacing={1}>{groupRows(rows).map(renderNode)}</Stack>
          </Grid>
          <Grid item xs={12}>
            <div className={classes.workoutTreadmillNameInput}>
              <TextField
                fullWidth
                required
                variant="filled"
                label="Workout name"
                value={name}
                error={name.trim() === ''}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </Grid>
        </Grid>
      )}
    </WorkoutsDialog>
  );
};
