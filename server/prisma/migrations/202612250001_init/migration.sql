-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('FAN', 'ADMIN');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('UPCOMING', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "PlayerRole" AS ENUM ('BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKET_KEEPER');

-- CreateEnum
CREATE TYPE "PredictionBucket" AS ENUM ('0-5', '6-10', '11+');

-- CreateEnum
CREATE TYPE "ExtraType" AS ENUM ('WIDE', 'NO_BALL', 'BYE', 'LEG_BYE', 'PENALTY');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'FAN',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" VARCHAR(64) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'UPCOMING',
    "cycle" INTEGER NOT NULL DEFAULT 1,
    "starts_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "ball_sequence" INTEGER NOT NULL DEFAULT 0,
    "current_innings" INTEGER NOT NULL DEFAULT 1,
    "current_over" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "team" VARCHAR(120) NOT NULL,
    "role" "PlayerRole" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_players" (
    "match_id" VARCHAR(64) NOT NULL,
    "player_id" UUID NOT NULL,
    "batting_order" INTEGER,

    CONSTRAINT "match_players_pkey" PRIMARY KEY ("match_id","player_id")
);

-- CreateTable
CREATE TABLE "balls" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "cycle" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "innings" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "delivery" INTEGER NOT NULL,
    "batter_runs" INTEGER NOT NULL DEFAULT 0,
    "extra_runs" INTEGER NOT NULL DEFAULT 0,
    "is_legal_delivery" BOOLEAN NOT NULL DEFAULT true,
    "extra_type" "ExtraType",
    "is_wicket" BOOLEAN NOT NULL DEFAULT false,
    "striker_id" UUID,
    "bowler_id" UUID,
    "ai_commentary" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "balls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "predictions" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "cycle" INTEGER NOT NULL,
    "innings" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "bucket" "PredictionBucket" NOT NULL,
    "predicted_by_id" UUID NOT NULL,
    "awarded_points" INTEGER NOT NULL DEFAULT 0,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "predictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "author_id" UUID,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "matches_status_idx" ON "matches"("status");

-- CreateIndex
CREATE INDEX "matches_starts_at_idx" ON "matches"("starts_at");

-- CreateIndex
CREATE INDEX "matches_status_starts_at_idx" ON "matches"("status", "starts_at");

-- CreateIndex
CREATE INDEX "matches_status_cycle_current_innings_current_over_idx" ON "matches"("status", "cycle", "current_innings", "current_over");

-- CreateIndex
CREATE INDEX "players_team_idx" ON "players"("team");

-- CreateIndex
CREATE INDEX "players_name_idx" ON "players"("name");

-- CreateIndex
CREATE INDEX "match_players_player_id_idx" ON "match_players"("player_id");

-- CreateIndex
CREATE INDEX "balls_match_id_cycle_sequence_idx" ON "balls"("match_id", "cycle", "sequence");

-- CreateIndex
CREATE INDEX "balls_match_id_cycle_innings_over_delivery_idx" ON "balls"("match_id", "cycle", "innings", "over", "delivery");

-- CreateIndex
CREATE INDEX "balls_match_id_cycle_innings_is_legal_delivery_idx" ON "balls"("match_id", "cycle", "innings", "is_legal_delivery");

-- CreateIndex
CREATE INDEX "balls_match_id_cycle_innings_over_is_legal_delivery_idx" ON "balls"("match_id", "cycle", "innings", "over", "is_legal_delivery");

-- CreateIndex
CREATE INDEX "balls_striker_id_idx" ON "balls"("striker_id");

-- CreateIndex
CREATE INDEX "balls_bowler_id_idx" ON "balls"("bowler_id");

-- CreateIndex
CREATE UNIQUE INDEX "balls_match_id_sequence_key" ON "balls"("match_id", "sequence");

-- CreateIndex
CREATE INDEX "predictions_match_id_cycle_innings_over_resolved_at_idx" ON "predictions"("match_id", "cycle", "innings", "over", "resolved_at");

-- CreateIndex
CREATE INDEX "predictions_match_id_cycle_resolved_at_idx" ON "predictions"("match_id", "cycle", "resolved_at");

-- CreateIndex
CREATE INDEX "predictions_match_id_predicted_by_id_awarded_points_idx" ON "predictions"("match_id", "predicted_by_id", "awarded_points");

-- CreateIndex
CREATE INDEX "predictions_predicted_by_id_awarded_points_idx" ON "predictions"("predicted_by_id", "awarded_points");

-- CreateIndex
CREATE UNIQUE INDEX "predictions_match_id_cycle_innings_over_predicted_by_id_key" ON "predictions"("match_id", "cycle", "innings", "over", "predicted_by_id");

-- CreateIndex
CREATE INDEX "chat_messages_match_id_created_at_idx" ON "chat_messages"("match_id", "created_at");

-- CreateIndex
CREATE INDEX "chat_messages_author_id_idx" ON "chat_messages"("author_id");

-- AddForeignKey
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_striker_id_fkey" FOREIGN KEY ("striker_id") REFERENCES "players"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_bowler_id_fkey" FOREIGN KEY ("bowler_id") REFERENCES "players"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_predicted_by_id_fkey" FOREIGN KEY ("predicted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
