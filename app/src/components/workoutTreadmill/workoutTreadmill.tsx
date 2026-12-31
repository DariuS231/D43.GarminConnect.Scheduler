import * as React from 'react';
import DialogContentText from '@mui/material/DialogContentText';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { WorkoutsDialog } from '../workoutsDialog';
import { WorkoutsContext } from '../../providers/workouts';
import { LoadingContext } from '../../providers/loading';
import { WorkoutScreen, WorkoutsManagementContext } from '../../providers/workoutsManagement';
import { createWorkoutPayload } from '../workoutImporter/workoutImporter.utils';
import { applyEdits, convertedTotalSeconds, convertToTreadmill } from './workoutTreadmill.utils';
import { formatDistance, formatDuration, paceSecondsPerKm, parseDuration, secondsFromPace } from './workoutTreadmill.math';
import { ITreadmillConversion, ITreadmillRow, NotConvertedReason } from './workoutTreadmill.types';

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

  const renderRow = (row: ITreadmillRow): JSX.Element => (
    <TableRow key={row.key}>
      <TableCell sx={{ pl: 2 + row.depth * 3 }}>
        {row.description || row.label}
      </TableCell>
      <TableCell>{row.distanceMeters !== undefined ? formatDistance(row.distanceMeters) : '—'}</TableCell>
      {row.converted
        ? (['pace', 'time'] as Field[]).map((field) => (
          <TableCell key={field}>
            <TextField
              size="small"
              variant="standard"
              label={field === 'pace' ? 'Pace' : 'Time'}
              value={displayed(row, field)}
              error={!!invalidKeys[fieldKey(row, field)]}
              onChange={(e) => onEdit(row, field, e.target.value)}
              sx={{ width: '6rem' }}
            />
          </TableCell>
          ))
        : (
          <TableCell colSpan={2}>
            <Typography variant="body2" color="text.secondary">
              {row.kind === 'repeat' ? '' : `not converted (${REASON_TEXT[row.reason as NotConvertedReason]})`}
            </Typography>
          </TableCell>
          )}
    </TableRow>
  );

  return (
    <WorkoutsDialog
      title="Treadmill version"
      maxWidth="md"
      onCancelClick={onCancelClick}
      onSaveClick={onSaveClick}
      disableSaveButton={!canSave}
    >
      {loadFailed && (
        <DialogContentText color="error">Couldn&apos;t load this workout from Garmin Connect.</DialogContentText>
      )}
      {saveFailed && (
        <DialogContentText color="error">Couldn&apos;t save the treadmill workout to Garmin Connect.</DialogContentText>
      )}
      {conversion && !hasConverted && (
        <DialogContentText>This workout has no distance steps with a pace target to convert.</DialogContentText>
      )}
      {conversion && (
        <>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Step</TableCell>
                <TableCell>Distance</TableCell>
                <TableCell>Pace /km</TableCell>
                <TableCell>Time</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>{rows.map(renderRow)}</TableBody>
          </Table>
          <Typography sx={{ mt: 2 }}>
            {`Converted total ≈ ${formatDuration(convertedTotalSeconds(rows, secondsByKey))}`}
          </Typography>
          <TextField
            sx={{ mt: 2 }}
            fullWidth
            required
            variant="filled"
            label="Workout name"
            value={name}
            error={name.trim() === ''}
            onChange={(e) => setName(e.target.value)}
          />
        </>
      )}
    </WorkoutsDialog>
  );
};
