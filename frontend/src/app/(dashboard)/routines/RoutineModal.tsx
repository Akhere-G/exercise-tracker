"use client";
import { toast } from "sonner";
import { Button } from "@/src/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/src/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/src/components/ui/dropdown-menu";
import { track } from "@/src/features/analytics/utils";
import { useWeightUnit } from "@/src/features/profile/components/ProfileProvider";
import MoveRoutineDialog from "@/src/features/plans/components/MoveRoutineDialog";
import type { Plan } from "@/src/features/plans/types";
import { deleteRoutine } from "@/src/features/routines/actions";
import { Routine } from "@/src/features/routines/types";
import { routineToText } from "@/src/features/routines/utils";
import { shareText } from "@/src/features/share/utils";
import { MoreVertical } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function RoutineModal({
  routine,
  plans,
}: {
  routine: Routine;
  plans: Plan[];
}) {
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  const router = useRouter();
  const weightUnit = useWeightUnit();

  const share = async () => {
    try {
      const method = await shareText({
        title: routine.name,
        text: routineToText(routine, weightUnit),
      });
      if (method === "cancelled") return;
      track("share_routine", { method });
      if (method === "copy") toast.success("Routine copied");
    } catch {
      toast.error("Could not share the routine.");
    }
  };

  return (
    <div>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="p-2"
          aria-label={`${routine.name} options`}
        >
          <MoreVertical size={16} />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem
            onClick={() => router.push(`/routines/${routine.id}`)}
          >
            Details
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => router.push(`/routines/edit/${routine.id}`)}
          >
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setMoveOpen(true)}>
            Move to…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={share}>Share</DropdownMenuItem>
          <DropdownMenuItem
            asChild
            className="font-normal text-popover-foreground hover:opacity-100"
          >
            <a
              href={`/api/export/routines?routineId=${routine.id}`}
              download
              onClick={() => track("click_export_data")}
            >
              Export CSV
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDeleteModalOpen(true)}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <MoveRoutineDialog
        routine={routine}
        plans={plans}
        open={moveOpen}
        onOpenChange={setMoveOpen}
      />

      <Dialog
        open={deleteModalOpen}
        onOpenChange={(open) => setDeleteModalOpen(open)}
      >
        <DialogContent>
          <DialogTitle>Delete {routine.name}?</DialogTitle>
          <DialogDescription>
            Do you want to delete this routine permanently?
          </DialogDescription>
          <DialogFooter>
            <DialogClose>Close</DialogClose>
            <Button
              variant="destructive"
              onClick={async () => {
                const response = await deleteRoutine(routine.id);
                if (response.success) {
                  track("delete_routine");
                  router.refresh();
                } else {
                  toast.error(
                    response.error ?? "Could not delete the routine.",
                  );
                }
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
