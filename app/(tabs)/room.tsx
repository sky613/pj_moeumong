import { Screen } from '../../src/shared/common';
import { RoomPreview } from '../../src/features/home/RoomPreview';

export default function RoomScreen() {
  return (
    <Screen title="작은 방">
      <RoomPreview />
    </Screen>
  );
}
